package main

import (
_ "embed"
"fmt"
"net/http"
"os"
"os/exec"
"path/filepath"
"syscall"
"time"
"unsafe"
)

//go:embed print-bridge.exe
var embeddedBridgeExe []byte

func showMessageBox(title, text string, flags uint32) {
user32 := syscall.NewLazyDLL("user32.dll")
msgBox := user32.NewProc("MessageBoxW")
tPtr, _ := syscall.UTF16PtrFromString(title)
mPtr, _ := syscall.UTF16PtrFromString(text)
_, _, _ = msgBox.Call(0, uintptr(unsafe.Pointer(mPtr)), uintptr(unsafe.Pointer(tPtr)), uintptr(flags))
}

func main() {
installDir := `C:\SYSPro-PrintBridge`
exePath := filepath.Join(installDir, "print-bridge.exe")

_ = exec.Command("taskkill", "/F", "/IM", "print-bridge.exe").Run()
time.Sleep(400 * time.Millisecond)

if err := os.MkdirAll(installDir, 0o755); err != nil {
showMessageBox("SYSPro Print Bridge Installer", "Gagal membuat folder "+installDir+":\n"+err.Error(), 0x10)
return
}
if err := os.WriteFile(exePath, embeddedBridgeExe, 0o755); err != nil {
showMessageBox("SYSPro Print Bridge Installer", "Gagal menyalin print-bridge.exe:\n"+err.Error(), 0x10)
return
}

// Daftarkan ke Windows Startup (Registry Run + Folder Startup)
_ = exec.Command("reg", "add", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`,
"/v", "SYSProPrintBridge", "/t", "REG_SZ", "/d", fmt.Sprintf(`"%s"`, exePath), "/f").Run()

startupDir := filepath.Join(os.Getenv("APPDATA"), `Microsoft\Windows\Start Menu\Programs\Startup`)
lnkPath := filepath.Join(startupDir, "SYSPro-PrintBridge.lnk")
psShortcut := fmt.Sprintf(`$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%s'); $s.TargetPath = '%s'; $s.WorkingDirectory = '%s'; $s.Save()`, lnkPath, exePath, installDir)
_ = exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", psShortcut).Run()

// Jalankan print-bridge.exe di background
cmd := exec.Command(exePath)
cmd.Dir = installDir
if err := cmd.Start(); err != nil {
showMessageBox("SYSPro Print Bridge Installer", "File terpasang, namun gagal menjalankan service:\n"+err.Error(), 0x10)
return
}

client := &http.Client{Timeout: 800 * time.Millisecond}
healthy := false
for i := 0; i < 6; i++ {
time.Sleep(350 * time.Millisecond)
if resp, err := client.Get("http://127.0.0.1:9100/health"); err == nil {
resp.Body.Close()
if resp.StatusCode == http.StatusOK {
healthy = true
break
}
}
}

if healthy {
showMessageBox(
"SYSPro Print Bridge Installer",
"Instalasi SYSPro Print Bridge BERHASIL!\n\n"+
"• Lokasi Program: C:\\SYSPro-PrintBridge\\print-bridge.exe\n"+
"• Startup System: Aktif (Otomatis jalan saat Windows menyala)\n"+
"• Status Layanan: ON (http://127.0.0.1:9100)\n\n"+
"Siap mencetak Nota (ESC/POS), Label Barcode (TSPL), dan membuka Cash Drawer.",
0x40,
)
} else {
showMessageBox(
"SYSPro Print Bridge Installer",
"Instalasi selesai dan terdaftar di Startup Windows,\nnamun port 127.0.0.1:9100 belum merespons.\nPeriksa Windows Firewall atau jalankan ulang C:\\SYSPro-PrintBridge\\print-bridge.exe.",
0x30,
)
}
}
