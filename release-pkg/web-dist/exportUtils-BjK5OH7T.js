const M=new Intl.NumberFormat("id-ID",{maximumFractionDigits:2}),N=new Intl.NumberFormat("id-ID",{maximumFractionDigits:0});function j(t){const e=t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,64),n=new Date().toISOString().slice(0,10);return`${e||"export-data"}_${n}`}function L(t){return(t.replace(/[\\/*?:[\]]/g," ").trim()||"Data").slice(0,31)}function z(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}function v(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}function S(t,e){return e.accessor?e.accessor(t):t[e.key]}function P(t,e){return t==null||t===""?"-":typeof t=="boolean"?t?"Ya":"Tidak":typeof t=="number"&&Number.isFinite(t)?e.isMoney?`Rp ${N.format(t)}`:M.format(t):String(t)}function R(t){return t.filter(e=>{if(e.excludeFromExport||e.key.startsWith("_"))return!1;const n=e.key.toLowerCase(),a=e.header.trim().toLowerCase();return!(n==="image_url"||a==="foto"||a==="aksi")}).map(e=>({key:e.key,header:e.header,accessor:e.exportAccessor??e.accessor,isMoney:e.isMoney,align:e.align,width:e.width}))}const H=(()=>{const t=new Uint32Array(256);for(let e=0;e<256;e++){let n=e;for(let a=0;a<8;a++)n=(n&1)!==0?3988292384^n>>>1:n>>>1;t[e]=n>>>0}return t})();function X(t){let e=4294967295;for(let n=0;n<t.length;n++)e=H[(e^t[n])&255]^e>>>8;return(e^4294967295)>>>0}function O(t){const e=new TextEncoder,n=[],a=[];let p=0;for(const s of t){const c=e.encode(s.name),w=e.encode(s.content),i=X(w),f=new Uint8Array(30+c.length),h=new DataView(f.buffer);h.setUint32(0,67324752,!0),h.setUint16(4,20,!0),h.setUint16(6,2048,!0),h.setUint16(8,0,!0),h.setUint16(10,0,!0),h.setUint16(12,0,!0),h.setUint32(14,i,!0),h.setUint32(18,w.length,!0),h.setUint32(22,w.length,!0),h.setUint16(26,c.length,!0),h.setUint16(28,0,!0),f.set(c,30),n.push(f,w);const y=new Uint8Array(46+c.length),l=new DataView(y.buffer);l.setUint32(0,33639248,!0),l.setUint16(4,20,!0),l.setUint16(6,20,!0),l.setUint16(8,2048,!0),l.setUint16(10,0,!0),l.setUint16(12,0,!0),l.setUint16(14,0,!0),l.setUint32(16,i,!0),l.setUint32(20,w.length,!0),l.setUint32(24,w.length,!0),l.setUint16(28,c.length,!0),l.setUint16(30,0,!0),l.setUint16(32,0,!0),l.setUint16(34,0,!0),l.setUint16(36,0,!0),l.setUint32(38,0,!0),l.setUint32(42,p,!0),y.set(c,46),a.push(y),p+=f.length+w.length}const x=a.reduce((s,c)=>s+c.length,0),o=new Uint8Array(22),d=new DataView(o.buffer);d.setUint32(0,101010256,!0),d.setUint16(4,0,!0),d.setUint16(6,0,!0),d.setUint16(8,t.length,!0),d.setUint16(10,t.length,!0),d.setUint32(12,x,!0),d.setUint32(16,p,!0),d.setUint16(20,0,!0);const k=p+x+o.length,I=new Uint8Array(k);let r=0;for(const s of n)I.set(s,r),r+=s.length;for(const s of a)I.set(s,r),r+=s.length;return I.set(o,r),I}function C(t){let e=t+1,n="";for(;e>0;){const a=(e-1)%26;n=String.fromCharCode(65+a)+n,e=Math.floor((e-1)/26)}return n}function V(t,e){const n=URL.createObjectURL(t),a=document.createElement("a");a.href=n,a.download=e,document.body.appendChild(a),a.click(),document.body.removeChild(a),window.setTimeout(()=>URL.revokeObjectURL(n),1e3)}function _(t){const e=t.columns.filter(m=>!m.excludeFromExport);if(e.length===0)return!1;const n=L(t.sheetName||t.title),a=new Date().toLocaleString("id-ID",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}),p=e.map(m=>Math.max(12,m.header.length+4)),x=[];let o=1;const d=(m,u,g,b)=>`<c r="${C(m)}${u}" t="inlineStr" s="${b}"><is><t xml:space="preserve">${z(g)}</t></is></c>`,k=(m,u,g,b)=>`<c r="${C(m)}${u}" t="n" s="${b}"><v>${g}</v></c>`;x.push(`<row r="${o}" ht="24" customHeight="1">${d(0,o,t.title,1)}</row>`),o++;const I=[t.subtitle,`Dicetak: ${a}`,`Total Baris: ${t.rows.length}`].filter(Boolean).join("  |  ");if(x.push(`<row r="${o}" ht="18" customHeight="1">${d(0,o,I,2)}</row>`),o++,t.summaries&&t.summaries.length>0){const m=t.summaries.map(u=>`${u.label}: ${u.value}`).join("   •   ");x.push(`<row r="${o}" ht="19" customHeight="1">${d(0,o,m,6)}</row>`),o++}o++;const r=e.map((m,u)=>d(u,o,m.header,3)).join("");x.push(`<row r="${o}" ht="22" customHeight="1">${r}</row>`);const s=o;o++;const c=new Map;for(const m of t.rows){const u=[];e.forEach((g,b)=>{const F=S(m,g);if(typeof F=="number"&&Number.isFinite(F)){const T=g.isMoney?5:4;u.push(k(b,o,F,T)),g.isMoney&&c.set(b,(c.get(b)??0)+F),p[b]=Math.max(p[b],String(Math.round(F)).length+6)}else{const T=F==null||F===""?"":typeof F=="boolean"?F?"Ya":"Tidak":String(F);u.push(d(b,o,T,4)),p[b]=Math.max(p[b],Math.min(44,T.length+3))}}),x.push(`<row r="${o}">${u.join("")}</row>`),o++}if(t.includeTotalsRow!==!1&&c.size>0&&t.rows.length>0){const m=[];e.forEach((u,g)=>{g===0&&!c.has(0)?m.push(d(g,o,"TOTAL",7)):c.has(g)?m.push(k(g,o,c.get(g),8)):m.push(d(g,o,"",7))}),x.push(`<row r="${o}" ht="21" customHeight="1">${m.join("")}</row>`)}const i=p.map((m,u)=>`<col min="${u+1}" max="${u+1}" width="${Math.min(46,Math.max(10,m))}" customWidth="1"/>`).join(""),f=C(e.length-1),h=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${s}" topLeftCell="A${s+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${i}</cols><sheetData>${x.join("")}</sheetData><autoFilter ref="A${s}:${f}${s+Math.max(1,t.rows.length)}"/></worksheet>`,y='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts><fonts count="5"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF1E1B4B"/><name val="Calibri"/></font><font><i/><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf><xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="164" fontId="4" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf></cellXfs></styleSheet>',l='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',$='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',U=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${z(n)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,A=O([{name:"[Content_Types].xml",content:l},{name:"_rels/.rels",content:$},{name:"xl/workbook.xml",content:U},{name:"xl/_rels/workbook.xml.rels",content:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},{name:"xl/styles.xml",content:y},{name:"xl/worksheets/sheet1.xml",content:h}]),E=t.fileName?t.fileName.replace(/\.(xlsx|xls|csv)$/i,""):j(t.title),B=new Blob([A],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});return V(B,`${E}.xlsx`),!0}function W(t){var w;const e=t.columns.filter(i=>!i.excludeFromExport);if(e.length===0)return!1;const n=t.orientation&&t.orientation!=="auto"?t.orientation:e.length>=7?"landscape":"portrait",a=new Date().toLocaleString("id-ID",{day:"2-digit",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"}),p=new Map,x=t.rows.map((i,f)=>{const h=e.map((y,l)=>{const $=S(i,y);y.isMoney&&typeof $=="number"&&Number.isFinite($)&&p.set(l,(p.get(l)??0)+$);const U=y.align??(y.isMoney||y.isNumber||typeof $=="number"?"right":"left"),D=P($,y);return`<td style="text-align:${U}">${v(D)}</td>`}).join("");return`<tr class="${f%2===1?"zebra":""}">${h}</tr>`}).join(""),d=t.includeTotalsRow!==!1&&p.size>0&&t.rows.length>0?`<tfoot><tr class="total-row">${e.map((i,f)=>f===0&&!p.has(0)?'<td style="text-align:left">TOTAL</td>':p.has(f)?`<td style="text-align:right">Rp ${v(N.format(p.get(f)))}</td>`:"<td></td>").join("")}</tr></tfoot>`:"",k=t.summaries&&t.summaries.length>0?`<div class="summary-grid">${t.summaries.map(i=>`<div class="summary-card"><div class="summary-label">${v(i.label)}</div><div class="summary-val">${v(String(i.value))}</div></div>`).join("")}</div>`:"",I=`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${v(t.title)}</title>
  <style>
    @page { size: A4 ${n}; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 10px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #4338ca;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .brand { font-size: 10px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 0.06em; }
    .title { font-size: 16px; font-weight: 800; color: #0f172a; margin: 2px 0; }
    .subtitle { font-size: 10px; color: #475569; }
    .meta { text-align: right; font-size: 9px; color: #475569; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .summary-card {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 6px 8px;
      background: #f8fafc;
    }
    .summary-label { font-size: 8px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .summary-val { font-size: 12px; font-weight: 800; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    th {
      background: #4338ca;
      color: #ffffff;
      font-weight: 700;
      padding: 6px 7px;
      border: 1px solid #3730a3;
      text-align: left;
      white-space: nowrap;
    }
    td {
      padding: 5px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }
    tr.zebra td { background: #f8fafc; }
    tr.total-row td {
      background: #eef2ff;
      font-weight: 800;
      color: #1e1b4b;
      border-top: 2px solid #4338ca;
    }
    .footer {
      margin-top: 10px;
      font-size: 8.5px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${v(t.storeName||"SYSPro POS Platform")}</div>
      <div class="title">${v(t.title)}</div>
      ${t.subtitle?`<div class="subtitle">${v(t.subtitle)}</div>`:""}
    </div>
    <div class="meta">
      <div><strong>Dicetak:</strong> ${v(a)}</div>
      <div><strong>Jumlah Baris:</strong> ${t.rows.length}</div>
    </div>
  </div>
  ${k}
  <table>
    <thead>
      <tr>${e.map(i=>`<th style="text-align:${i.align??(i.isMoney||i.isNumber?"right":"left")}">${v(i.header)}</th>`).join("")}</tr>
    </thead>
    <tbody>
      ${x||`<tr><td colspan="${e.length}" style="text-align:center;padding:18px;color:#64748b">Tidak ada data.</td></tr>`}
    </tbody>
    ${d}
  </table>
  <div class="footer">
    <span>Dokumen dihasilkan otomatis oleh SYSPro POS Backoffice</span>
    <span>Halaman PDF • Format A4 ${n==="landscape"?"Landscape":"Portrait"}</span>
  </div>
</body>
</html>`,r=document.createElement("iframe");r.style.position="fixed",r.style.right="0",r.style.bottom="0",r.style.width="0",r.style.height="0",r.style.border="0",document.body.appendChild(r);const s=(w=r.contentWindow)==null?void 0:w.document;if(!s||!r.contentWindow)return document.body.removeChild(r),!1;s.open(),s.write(I),s.close();const c=()=>{window.setTimeout(()=>{r.parentNode&&r.parentNode.removeChild(r)},800)};return r.contentWindow.onafterprint=c,window.setTimeout(()=>{var i,f;try{(i=r.contentWindow)==null||i.focus(),(f=r.contentWindow)==null||f.print()}finally{window.setTimeout(c,2500)}},180),!0}function Y(t,e,n){return _({...n,rows:t,columns:R(e)})}function G(t,e,n){return W({...n,rows:t,columns:R(e)})}export{Y as a,_ as b,W as c,G as e};
