/**
 * SYSPro Local Print Bridge (PC Kasir — Windows Direct Spooler & TCP ESC/POS)
 *
 * Menerima payload JSON dari Web POS (http://127.0.0.1:9100), lalu mencetak LANGSUNG
 * (silent, tanpa dialog preview browser) ke driver printer Windows lokal (misal POS58 Printer,
 * Xprinter XP-420B) via winspool.drv RAW atau Graphic PrintDocument (dengan Logo Nota).
 *
 * Jalankan: npm --prefix web-pos run print-bridge
 */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const PORT = Number(process.env.PRINT_BRIDGE_PORT || 9100);
const PRINTER_HOST = process.env.PRINTER_HOST || '';
const PRINTER_PORT = Number(process.env.PRINTER_PORT || 9100);
const DEFAULT_API_BASE = (process.env.API_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const BACKEND_UPLOADS_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../backend-go');

/**
 * Converts a logo (local file, /uploads/..., http(s)://, or data:image/...) into
 * ESC/POS GS v 0 monochrome raster bitmap bytes (composites transparent PNG onto white background).
 */
function buildLogoEscPosRaster(logoUrl, paperSize = '58mm') {
  return new Promise((resolve) => {
    let src = String(logoUrl || '').trim();
    if (!src) {
      resolve(Buffer.alloc(0));
      return;
    }
    if (src.startsWith('/uploads/')) {
      const localFile = path.join(BACKEND_UPLOADS_DIR, src.replace(/^\//, ''));
      if (fs.existsSync(localFile)) {
        src = localFile;
      } else {
        src = `${DEFAULT_API_BASE}${src}`;
      }
    }

    const tmpPs = path.join(os.tmpdir(), `syspro-logo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.ps1`);
    const safeSrc = src.replace(/'/g, "''");
    const maxW = String(paperSize) === '58mm' ? 224 : 320;
    const maxH = String(paperSize) === '58mm' ? 96 : 112;

    const psScript = `
Add-Type -AssemblyName System.Drawing
$src = '${safeSrc}'
$img = $null
try {
    if ($src.StartsWith('data:image/')) {
        $b64 = $src.Substring($src.IndexOf(',') + 1)
        $bytes = [Convert]::FromBase64String($b64)
        $ms = New-Object System.IO.MemoryStream(,$bytes)
        $img = [System.Drawing.Image]::FromStream($ms)
    } elseif ($src.StartsWith('http://') -or $src.StartsWith('https://')) {
        $wc = New-Object System.Net.WebClient
        $bytes = $wc.DownloadData($src)
        $ms = New-Object System.IO.MemoryStream(,$bytes)
        $img = [System.Drawing.Image]::FromStream($ms)
    } elseif (Test-Path $src) {
        $img = [System.Drawing.Image]::FromFile($src)
    }
} catch {
    exit 0
}
if ($img -eq $null) { exit 0 }

$ratio = [Math]::Min(${maxW} / [double]$img.Width, ${maxH} / [double]$img.Height)
if ($ratio -gt 1.0) { $ratio = 1.0 }
$w = [int]([Math]::Max(8, [Math]::Floor(($img.Width * $ratio) / 8.0) * 8))
$h = [int]([Math]::Max(8, [Math]::Round($img.Height * $ratio)))

$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::White)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 0, 0, $w, $h)
$g.Dispose()
$img.Dispose()

$wBytes = [int]($w / 8)
$out = New-Object System.Collections.Generic.List[byte]
# ESC a 1 (center) + GS v 0 m=0 xL xH yL yH
$out.AddRange([byte[]]@(0x1b, 0x61, 0x01, 0x1d, 0x76, 0x30, 0x00, [byte]($wBytes -band 0xff), [byte](($wBytes -shr 8) -band 0xff), [byte]($h -band 0xff), [byte](($h -shr 8) -band 0xff)))
for ($y = 0; $y -lt $h; $y++) {
    for ($bx = 0; $bx -lt $wBytes; $bx++) {
        [byte]$b = 0
        for ($bit = 0; $bit -lt 8; $bit++) {
            $px = $bmp.GetPixel($bx * 8 + $bit, $y)
            $lum = 0.299 * $px.R + 0.587 * $px.G + 0.114 * $px.B
            if ($lum -lt 165) {
                $b = $b -bor (1 -shl (7 - $bit))
            }
        }
        $out.Add($b)
    }
}
$out.Add(0x0a)
$bmp.Dispose()
Write-Output ([Convert]::ToBase64String($out.ToArray()))
`;
    fs.writeFileSync(tmpPs, psScript, 'utf8');
    execFile(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      { timeout: 8000 },
      (err, stdout) => {
        try { fs.unlinkSync(tmpPs); } catch {}
        if (err || !stdout?.trim()) {
          resolve(Buffer.alloc(0));
          return;
        }
        try {
          resolve(Buffer.from(stdout.trim(), 'base64'));
        } catch {
          resolve(Buffer.alloc(0));
        }
      },
    );
  });
}

const ESC = 0x1b;
const GS = 0x1d;
const CMD_INIT = Buffer.from([ESC, 0x40]);
const CMD_ALIGN_CENTER = Buffer.from([ESC, 0x61, 0x01]);
const CMD_ALIGN_LEFT = Buffer.from([ESC, 0x61, 0x00]);
const CMD_BOLD_ON = Buffer.from([ESC, 0x45, 0x01]);
const CMD_BOLD_OFF = Buffer.from([ESC, 0x45, 0x00]);
const CMD_CUT = Buffer.from([GS, 0x56, 0x41, 0x03]);
const CMD_DRAWER_KICK = Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa]);

function listLocalWindowsPrinters() {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'powershell' : 'lpstat';
    const args = isWin
      ? [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Add-Type -AssemblyName System.Drawing; [System.Drawing.Printing.PrinterSettings]::InstalledPrinters',
        ]
      : ['-e'];
    execFile(cmd, args, { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) {
        resolve([]);
        return;
      }
      const list = Array.from(
        new Set(
          String(stdout)
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      );
      resolve(list);
    });
  });
}

/**
 * Direct silent RAW print to Windows Print Spooler (winspool.drv) — zero preview dialog.
 * Works for ESC/POS thermal receipt printers (POS58, Epson TM-T82) and TSPL/ZPL label printers (Xprinter XP-420B).
 */
function sendRawToWindowsPrinter(printerName, buffer, docName = 'SYSPro POS Raw Job') {
  return new Promise((resolve, reject) => {
    const tmpBin = path.join(os.tmpdir(), `syspro-raw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.bin`);
    const tmpPs = path.join(os.tmpdir(), `syspro-raw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.ps1`);
    fs.writeFileSync(tmpBin, buffer);

    const safePrinter = String(printerName).replace(/'/g, "''");
    const safeDoc = String(docName).replace(/'/g, "''");
    const safeFile = tmpBin.replace(/'/g, "''");

    const psScript = `
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public class SysproRawPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public class DOCINFOA {
        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
    }

    [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);

    [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);

    [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

    public static bool SendFile(string printerName, string filePath, string docName, out string err) {
        err = "";
        byte[] bytes = File.ReadAllBytes(filePath);
        IntPtr hPrinter;
        if (!OpenPrinter(printerName.Normalize(), out hPrinter, IntPtr.Zero)) {
            err = "OpenPrinter failed (Win32 error " + Marshal.GetLastWin32Error() + ") for: " + printerName;
            return false;
        }
        try {
            DOCINFOA di = new DOCINFOA();
            di.pDocName = docName;
            di.pDataType = "RAW";
            if (!StartDocPrinter(hPrinter, 1, di)) {
                err = "StartDocPrinter failed (Win32 error " + Marshal.GetLastWin32Error() + ")";
                return false;
            }
            try {
                if (!StartPagePrinter(hPrinter)) {
                    err = "StartPagePrinter failed (Win32 error " + Marshal.GetLastWin32Error() + ")";
                    return false;
                }
                IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
                try {
                    Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
                    Int32 written = 0;
                    if (!WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out written)) {
                        err = "WritePrinter failed (Win32 error " + Marshal.GetLastWin32Error() + ")";
                        return false;
                    }
                } finally {
                    Marshal.FreeCoTaskMem(pUnmanagedBytes);
                    EndPagePrinter(hPrinter);
                }
            } finally {
                EndDocPrinter(hPrinter);
            }
        } finally {
            ClosePrinter(hPrinter);
        }
        return true;
    }
}
"@
Add-Type -TypeDefinition $code -Language CSharp
$errMsg = ""
$ok = [SysproRawPrinter]::SendFile('${safePrinter}', '${safeFile}', '${safeDoc}', [ref]$errMsg)
if (-not $ok) {
    Write-Error $errMsg
    exit 1
}
Write-Output "OK"
`;

    fs.writeFileSync(tmpPs, psScript, 'utf8');
    execFile(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      { timeout: 10000 },
      (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpBin); } catch {}
        try { fs.unlinkSync(tmpPs); } catch {}
        if (err) {
          reject(new Error(stderr?.trim() || err.message || `Gagal cetak RAW ke ${printerName}`));
          return;
        }
        resolve({ mode: 'winspool_raw', printer_name: printerName, bytes: buffer.length, stdout: stdout.trim() });
      },
    );
  });
}

/**
 * Direct silent Graphic PrintDocument (supports Logo image + Windows Driver) — zero preview dialog.
 */
function printGraphicReceiptToWindowsPrinter(printerName, receipt, opts = {}) {
  return new Promise((resolve, reject) => {
    const tmpJson = path.join(os.tmpdir(), `syspro-gfx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`);
    const tmpPs = path.join(os.tmpdir(), `syspro-gfx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.ps1`);

    let logoUrl = String(opts.logo_url || '').trim();
    if (logoUrl.startsWith('/uploads/')) {
      logoUrl = `${DEFAULT_API_BASE}${logoUrl}`;
    }

    const payload = {
      printer_name: printerName,
      paper_size: opts.paper_size || '80mm',
      logo_url: logoUrl,
      receipt,
    };
    fs.writeFileSync(tmpJson, JSON.stringify(payload), 'utf8');

    const safeJson = tmpJson.replace(/'/g, "''");
    const psScript = `
Add-Type -AssemblyName System.Drawing
$data = Get-Content -Raw -Path '${safeJson}' | ConvertFrom-Json
$printerName = [string]$data.printer_name
$paperSize = [string]$data.paper_size
$is58 = $paperSize -eq '58mm'
$pageW = if ($is58) { 190 } else { 275 }
$chars = if ($is58) { 30 } else { 42 }

$logoImg = $null
if (-not [string]::IsNullOrWhiteSpace($data.logo_url)) {
    try {
        if ($data.logo_url.StartsWith('data:image/')) {
            $b64 = $data.logo_url.Substring($data.logo_url.IndexOf(',') + 1)
            $imgBytes = [Convert]::FromBase64String($b64)
            $ms = New-Object System.IO.MemoryStream(,$imgBytes)
            $logoImg = [System.Drawing.Image]::FromStream($ms)
        } elseif ($data.logo_url.StartsWith('http://') -or $data.logo_url.StartsWith('https://')) {
            $wc = New-Object System.Net.WebClient
            $imgBytes = $wc.DownloadData($data.logo_url)
            $ms = New-Object System.IO.MemoryStream(,$imgBytes)
            $logoImg = [System.Drawing.Image]::FromStream($ms)
        } elseif (Test-Path $data.logo_url) {
            $logoImg = [System.Drawing.Image]::FromFile($data.logo_url)
        }
    } catch {}
}

$pd = New-Object System.Drawing.Printing.PrintDocument
$pd.DocumentName = "SYSPro Receipt " + $data.receipt.kode_penjualan
$pd.PrinterSettings.PrinterName = $printerName
$pd.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(4, 4, 4, 4)

if (-not $pd.PrinterSettings.IsValid) {
    Write-Error ("Printer Windows tidak ditemukan: " + $printerName)
    exit 1
}

$pd.add_PrintPage({
    param($sender, $e)
    $g = $e.Graphics
    $fHead = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 9 } else { 10 }), [System.Drawing.FontStyle]::Bold)
    $fBody = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 7.5 } else { 8.5 }), [System.Drawing.FontStyle]::Regular)
    $fBold = New-Object System.Drawing.Font("Consolas", $(if ($is58) { 8 } else { 9 }), [System.Drawing.FontStyle]::Bold)
    $sfCenter = New-Object System.Drawing.StringFormat
    $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
    $y = 6

    if ($logoImg -ne $null) {
        $maxW = if ($is58) { 100 } else { 140 }
        $maxH = 52
        $ratio = [Math]::Min($maxW / [double]$logoImg.Width, $maxH / [double]$logoImg.Height)
        $w = [int]([Math]::Max(20, $logoImg.Width * $ratio))
        $h = [int]([Math]::Max(20, $logoImg.Height * $ratio))
        $x = [int](($pageW - $w) / 2)
        $g.DrawImage($logoImg, $x, $y, $w, $h)
        $y += $h + 6
    }

    $headers = $data.receipt.header_lines
    if ($headers -and $headers.Count -gt 0) {
        $g.DrawString([string]$headers[0], $fHead, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 18)), $sfCenter)
        $y += 16
        for ($i = 1; $i -lt $headers.Count; $i++) {
            $g.DrawString([string]$headers[$i], $fBody, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 14)), $sfCenter)
            $y += 13
        }
    }

    $sep = "-" * $chars
    $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    $g.DrawString(("No   : " + $data.receipt.kode_penjualan), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    $g.DrawString(("Kasir: " + $data.receipt.cashier_name), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12

    foreach ($it in $data.receipt.items) {
        $nm = if ($it.nama_produk) { [string]$it.nama_produk } else { [string]$it.kode_produk }
        if ($nm.Length -gt $chars) { $nm = $nm.Substring(0, $chars) }
        $g.DrawString($nm, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
        $left = " " + $it.jumlah + " x " + ([string]::Format("{0:N0}", [double]$it.harga))
        $right = [string]::Format("{0:N0}", [double]$it.total)
        $pad = [Math]::Max(1, $chars - $left.Length - $right.Length)
        $g.DrawString(($left + (" " * $pad) + $right), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    }

    $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    $totL = "TOTAL"
    $totR = [string]::Format("Rp {0:N0}", [double]$data.receipt.grand_total)
    $g.DrawString(($totL + (" " * [Math]::Max(1, $chars - $totL.Length - $totR.Length)) + $totR), $fBold, [System.Drawing.Brushes]::Black, 2, $y); $y += 14
    $payL = "Bayar"
    $payR = [string]::Format("Rp {0:N0}", [double]$data.receipt.uang_diterima)
    $g.DrawString(($payL + (" " * [Math]::Max(1, $chars - $payL.Length - $payR.Length)) + $payR), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    $chgL = "Kembali"
    $chgR = [string]::Format("Rp {0:N0}", [double]$data.receipt.kembalian)
    $g.DrawString(($chgL + (" " * [Math]::Max(1, $chars - $chgL.Length - $chgR.Length)) + $chgR), $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 14

    $g.DrawString($sep, $fBody, [System.Drawing.Brushes]::Black, 2, $y); $y += 12
    foreach ($fl in $data.receipt.footer_lines) {
        $g.DrawString([string]$fl, $fBody, [System.Drawing.Brushes]::Black, (New-Object System.Drawing.RectangleF(0, $y, $pageW, 16)), $sfCenter)
        $y += 13
    }
    $e.HasMorePages = $false
})

$pd.Print()
if ($logoImg -ne $null) { $logoImg.Dispose() }
Write-Output "OK"
`;

    fs.writeFileSync(tmpPs, psScript, 'utf8');
    execFile(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpPs],
      { timeout: 15000 },
      (err, stdout, stderr) => {
        try { fs.unlinkSync(tmpJson); } catch {}
        try { fs.unlinkSync(tmpPs); } catch {}
        if (err) {
          reject(new Error(stderr?.trim() || err.message || `Gagal cetak Graphic ke ${printerName}`));
          return;
        }
        resolve({ mode: 'winspool_graphic', printer_name: printerName, stdout: stdout.trim() });
      },
    );
  });
}

function formatMoney(v) {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.round(Number(v) || 0));
}

function lineLR(left, right, width = 32) {
  const l = String(left ?? '');
  const r = String(right ?? '');
  const space = Math.max(1, width - l.length - r.length);
  return `${l}${' '.repeat(space)}${r}\n`;
}

function buildReceiptEscPos(receipt, opts = {}) {
  const is58 = String(opts.paper_size || '58mm') === '58mm';
  const width = is58 ? 32 : 48;
  const sep = '-'.repeat(width) + '\n';
  const feedLines = Math.max(1, Math.min(12, Number(opts.raw_print_line_count ?? 3)));
  const autoCut = opts.is_auto_cut !== false;
  const openDrawer = Boolean(opts.openDrawer);

  const chunks = [CMD_INIT, CMD_ALIGN_CENTER];
  if (opts.logoRaster && opts.logoRaster.length > 0) {
    chunks.push(opts.logoRaster);
  }
  chunks.push(CMD_BOLD_ON);
  const headers = receipt.header_lines?.length ? receipt.header_lines : ['SYSPro Point of Sales'];
  chunks.push(Buffer.from(`${headers[0]}\n`, 'utf8'), CMD_BOLD_OFF);
  for (let i = 1; i < headers.length; i++) {
    chunks.push(Buffer.from(`${headers[i]}\n`, 'utf8'));
  }
  chunks.push(
    CMD_ALIGN_LEFT,
    Buffer.from(sep),
    Buffer.from(`Faktur : ${receipt.kode_penjualan}\n`),
    Buffer.from(`Kasir  : ${receipt.cashier_name}\n`),
  );
  if (receipt.customer_name || receipt.customer_code) {
    const custLabel = [receipt.customer_code, receipt.customer_name].filter(Boolean).join(' - ');
    chunks.push(Buffer.from(`Cust   : ${custLabel}\n`, 'utf8'));
  }
  chunks.push(Buffer.from(sep));

  for (const item of receipt.items ?? []) {
    chunks.push(Buffer.from(`${item.nama_produk || item.kode_produk}\n`, 'utf8'));
    chunks.push(Buffer.from(lineLR(` ${item.jumlah} x ${formatMoney(item.harga)}`, formatMoney(item.total), width)));
  }

  chunks.push(Buffer.from(sep), Buffer.from(lineLR('Subtotal', formatMoney(receipt.subtotal), width)));
  if ((receipt.total_discount ?? 0) > 0) {
    chunks.push(Buffer.from(lineLR('Diskon', `-${formatMoney(receipt.total_discount)}`, width)));
  }
  chunks.push(CMD_BOLD_ON, Buffer.from(lineLR('GRAND TOTAL', formatMoney(receipt.grand_total), width)), CMD_BOLD_OFF);

  const payments = Array.isArray(receipt.payments) ? receipt.payments : [];
  let hasDeduksi = false;
  for (const pay of payments) {
    const m = String(pay.payment_method || 'cash').toLowerCase();
    let label = m.toUpperCase();
    if (m === 'deduksi') {
      label = 'DEDUKSI (POTONG GAJI)';
      hasDeduksi = true;
    } else if (m === 'cash') {
      label = 'TUNAI';
    } else if (m === 'debit_card') {
      label = 'DEBIT';
    } else if (m === 'credit_card') {
      label = 'KREDIT';
    }
    chunks.push(Buffer.from(lineLR(label, formatMoney(pay.amount), width)));
  }

  chunks.push(
    Buffer.from(lineLR('Bayar', formatMoney(receipt.uang_diterima), width)),
    Buffer.from(lineLR('Kembalian', formatMoney(receipt.kembalian), width)),
    Buffer.from(sep),
  );

  if (hasDeduksi) {
    chunks.push(
      CMD_ALIGN_CENTER,
      CMD_BOLD_ON,
      Buffer.from('BUKTI POTONG GAJI KARYAWAN\n', 'utf8'),
      CMD_BOLD_OFF,
      CMD_ALIGN_LEFT,
      Buffer.from(`Karyawan: ${receipt.customer_name || receipt.customer_code || '-'}\n`, 'utf8'),
      Buffer.from('\nTTD Karyawan:\n\n\n(____________________________)\n', 'utf8'),
      Buffer.from(sep),
    );
  }

  chunks.push(CMD_ALIGN_CENTER);
  for (const footer of receipt.footer_lines ?? ['Terima kasih!']) {
    chunks.push(Buffer.from(`${footer}\n`, 'utf8'));
  }
  chunks.push(Buffer.from('\n'.repeat(feedLines)));
  if (autoCut) {
    chunks.push(CMD_CUT);
  }
  if (openDrawer) {
    chunks.push(CMD_DRAWER_KICK);
  }
  return Buffer.concat(chunks);
}

function wrapTitleMaxTwoLines(title, maxCharsPerLine = 20) {
  const clean = String(title ?? '')
    .replace(/["\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [''];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const w of words) {
    if (!current) {
      current = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
    } else if ((current + ' ' + w).length <= maxCharsPerLine) {
      current += ' ' + w;
    } else {
      lines.push(current);
      if (lines.length === 2) {
        current = '';
        break;
      }
      current = w.length > maxCharsPerLine ? w.slice(0, maxCharsPerLine) : w;
    }
  }
  if (current && lines.length < 2) {
    lines.push(current);
  }
  if (lines.length === 2 && lines[1].length > maxCharsPerLine) {
    lines[1] = lines[1].slice(0, maxCharsPerLine);
  }
  return lines.slice(0, 2);
}

function buildLabelTspl(labels) {
  const expanded = [];
  for (const item of labels || []) {
    const qty = Math.max(1, Math.min(500, Math.round(Number(item.qty) || 1)));
    for (let i = 0; i < qty; i++) {
      expanded.push(item);
    }
  }
  if (expanded.length === 0) return Buffer.alloc(0);

  const COL_X = [8, 280];
  const cmds = ['SIZE 68 mm, 15 mm', 'GAP 2 mm, 0 mm', 'DIRECTION 1', 'DENSITY 8'];

  for (let idx = 0; idx < expanded.length; idx += 2) {
    cmds.push('CLS');
    for (let col = 0; col < 2; col++) {
      const lbl = expanded[idx + col];
      if (!lbl) continue;
      const x = COL_X[col];
      const titleLines = wrapTitleMaxTwoLines(lbl.nama_produk || lbl.title || lbl.kode_produk, 20);
      const barcode = String(lbl.kode_barcode || lbl.kode_produk || '').replace(/"/g, '').trim();
      const codeText = String(lbl.kode_barcode || lbl.kode_produk || '').replace(/"/g, '').slice(0, 22);
      const priceText = `Rp ${formatMoney(lbl.harga ?? lbl.price ?? 0)}`;

      if (titleLines.length === 1) {
        cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
        if (barcode) {
          cmds.push(`BARCODE ${x},21,"128",50,0,0,1,2,"${barcode}"`);
        }
        cmds.push(`TEXT ${x},74,"1",0,1,1,"${codeText}"`);
        cmds.push(`TEXT ${x},89,"1",0,1,1,"${priceText}"`);
      } else {
        cmds.push(`TEXT ${x},6,"1",0,1,1,"${titleLines[0]}"`);
        cmds.push(`TEXT ${x},19,"1",0,1,1,"${titleLines[1]}"`);
        if (barcode) {
          cmds.push(`BARCODE ${x},34,"128",42,0,0,1,2,"${barcode}"`);
        }
        cmds.push(`TEXT ${x},79,"1",0,1,1,"${codeText}"`);
        cmds.push(`TEXT ${x},94,"1",0,1,1,"${priceText}"`);
      }
    }
    cmds.push('PRINT 1,1');
  }

  return Buffer.from(cmds.join('\r\n') + '\r\n', 'utf8');
}

async function sendToPrinter(buffer, printerName = '', docName = 'SYSPro POS Job') {
  const targetName = String(printerName || '').trim();
  if (process.platform === 'win32' && targetName) {
    return sendRawToWindowsPrinter(targetName, buffer, docName);
  }
  if (PRINTER_HOST) {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: PRINTER_HOST, port: PRINTER_PORT }, () => {
        socket.write(buffer, () => {
          socket.end();
          resolve({ mode: 'tcp', host: PRINTER_HOST, port: PRINTER_PORT, bytes: buffer.length });
        });
      });
      socket.setTimeout(3000, () => {
        socket.destroy();
        reject(new Error(`Timeout connecting to printer ${PRINTER_HOST}:${PRINTER_PORT}`));
      });
      socket.on('error', reject);
    });
  }
  console.log('[PrintBridge DRY-RUN] Payload bytes:', buffer.length, '(printer_name kosong)');
  return { mode: 'dry-run', bytes: buffer.length };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', printer_host: PRINTER_HOST || 'winspool_direct' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/printers') {
      const printers = await listLocalWindowsPrinters();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, printers, count: printers.length, source: 'local_print_bridge' }));
      return;
    }

    if (req.method === 'POST' && req.url === '/print/receipt') {
      const body = await readJson(req);
      const printerName = String(body.printer_name || '').trim();
      const printMode = Number(body.print_mode || 1);
      const receipt = body.receipt || {};
      const openDrawer = Boolean(body.open_drawer);

      let result;
      if (process.platform === 'win32' && printerName && (printMode === 2 || printMode === 3)) {
        result = await printGraphicReceiptToWindowsPrinter(printerName, receipt, {
          paper_size: body.paper_size || '80mm',
          logo_url: body.logo_url || '',
        });
        if (openDrawer) {
          await sendRawToWindowsPrinter(printerName, CMD_DRAWER_KICK, 'SYSPro Cash Drawer').catch(() => {});
        }
      } else {
        const logoRaster = body.logo_url
          ? await buildLogoEscPosRaster(body.logo_url, body.paper_size || '80mm')
          : Buffer.alloc(0);
        const buf = buildReceiptEscPos(receipt, {
          paper_size: body.paper_size || '80mm',
          is_auto_cut: body.is_auto_cut !== false,
          raw_print_line_count: body.raw_print_line_count ?? 3,
          openDrawer,
          logoRaster,
        });
        result = await sendToPrinter(buf, printerName, `SYSPro Receipt ${receipt.kode_penjualan || ''}`);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
      return;
    }

    if (req.method === 'POST' && req.url === '/print/closing') {
      const body = await readJson(req);
      const c = body.closing_receipt || {};
      const printerName = String(body.printer_name || '').trim();
      const buf = Buffer.concat([
        CMD_INIT,
        CMD_ALIGN_CENTER,
        CMD_BOLD_ON,
        Buffer.from('CLOSING SHIFT KASIR\n'),
        CMD_BOLD_OFF,
        CMD_ALIGN_LEFT,
        Buffer.from(`Sesi   : #${c.id_sesi} (${c.kode_cabang})\n`),
        Buffer.from(`Kasir  : ${c.cashier_user_name}\n`),
        Buffer.from('--------------------------------\n'),
        Buffer.from(lineLR('Modal Awal', formatMoney(c.modal_awal))),
        Buffer.from(lineLR('Penjualan', formatMoney(c.total_penjualan_sistem))),
        Buffer.from(lineLR('Expected', formatMoney(c.expected_cash))),
        Buffer.from(lineLR('Fisik', formatMoney(c.total_uang_fisik))),
        CMD_BOLD_ON,
        Buffer.from(lineLR(`Selisih (${c.variance_status || ''})`, formatMoney(c.selisih))),
        CMD_BOLD_OFF,
        Buffer.from('\n\n\n'),
        CMD_CUT,
      ]);
      const result = await sendToPrinter(buf, printerName, `SYSPro Closing #${c.id_sesi || ''}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
      return;
    }

    if (req.method === 'POST' && req.url === '/print/label') {
      const body = await readJson(req);
      const labels = Array.isArray(body.labels) ? body.labels : [];
      const printerName = String(body.printer_name || '').trim();
      const rawCommands = typeof body.raw_commands === 'string' ? body.raw_commands : '';
      const docName = String(body.doc_name || 'SYSPro Barcode Label TSPL');
      const buf = rawCommands ? Buffer.from(rawCommands, 'utf8') : buildLabelTspl(labels);
      const result = await sendToPrinter(buf, printerName, docName);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result, tspl_preview: buf.toString('utf8') }));
      return;
    }

    if (req.method === 'POST' && req.url === '/drawer/open') {
      const body = await readJson(req).catch(() => ({}));
      const printerName = String(body.printer_name || '').trim();
      const result = await sendToPrinter(CMD_DRAWER_KICK, printerName, 'SYSPro Cash Drawer');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'NOT_FOUND' }));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
});

const LISTEN_HOST = process.env.PRINT_BRIDGE_HOST || '0.0.0.0';
server.listen(PORT, LISTEN_HOST, () => {
  console.log(
    `SYSPro Local Print Bridge aktif di http://127.0.0.1:${PORT} & LAN (${LISTEN_HOST}:${PORT}) — direct Windows Spooler + TCP`,
  );
});
