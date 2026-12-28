// Scritte, targhe e tabelle dei veicoli: le disegna Windows (System.Drawing), come le insegne dei negozi.
//   node src/veicoli/disegni.mjs   -> data/veicoli/tex/*.png
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hash, png } from '../lib.mjs';
import { leggi } from '../espace/immagini.mjs';
import { MODELLI, RIGHE, SCRITTE } from './scooter_marche.mjs';
import { LINEE } from './linee.mjs';

const D = path.resolve('data/veicoli/tex'); fs.mkdirSync(D, { recursive: true }); const V = [];
const img = (nome, w, h, fondo, op) => V.push({ nome, w, h, fondo, op }), T = (t, x, y, w, h, c, font = 'Arial', stile = 1, al = 0, stira = 1) => ({ k: 't', t, x, y, w, h, c, font, stile, al, stira }), R = (x, y, w, h, c) => ({ k: 'r', x, y, w, h, c }), P = (p, c) => ({ k: 'p', p: p.flat(), c });
{ // marche e modelli: maschera bianca su nero (il colore lo da' il materiale)
  const W = 1024, H = 1024, r = H / RIGHE, font = { honda_sh: 'Arial Black', piaggio_liberty: 'Segoe Script', vespa: 'Segoe Script', piaggio_beverly: 'Trebuchet MS', kymco_agility: 'Arial Black', kymco_people: 'Trebuchet MS', yamaha_xenter: 'Verdana', yamaha_tmax: 'Arial Black' }; img('vs_scritte', W, H, '#000000', SCRITTE.map((s, i) => { const [k, c] = s.split(':'), M = MODELLI[k], t = c === 'marca' ? M.marca : M.sigla; return T(t, (i % 2) * W / 2 + 8, Math.floor(i / 2) * r + 4, W / 2 - 16, r - 8, '#ffffff', c === 'marca' ? 'Arial Black' : font[k], c === 'marca' ? 0 : 3, 1); })); }
{ // targhe delle moto italiane, inventate: due lettere e cinque cifre
  const L = 'ABCDEFGHJKLMNPRSTVWXYZ', o = []; for (let i = 0; i < 8; i++) { const x = (i % 4) * 128, y = Math.floor(i / 4) * 128, a = L[Math.floor(hash(i + 5) * L.length)], b = 'E' + a, n = String(10000 + Math.floor(hash(i + 71) * 89999)); o.push(R(x, y, 128, 128, '#2a2a2a'), R(x + 3, y + 3, 122, 122, '#f2f2ee'), R(x + 3, y + 3, 17, 122, '#1c4aa0'), T('I', x + 3, y + 96, 17, 20, '#ffffff'), T(b, x + 22, y + 10, 100, 54, '#15161a', 'Arial', 1, 1), T(n, x + 21, y + 64, 104, 54, '#15161a', 'Arial', 1, 1)); } img('vs_targhe', 512, 256, '#2a2a2a', o); }
{ // tabella luminosa dei bus: numero della linea e destinazione
  const r = 128; img('ab_tabella', 1024, 2048, '#050403', LINEE.flatMap((l, i) => [T(l.ref, 6, i * r + 10, 236, r - 20, '#ffa21c', 'Consolas', 1, 1), T(l.a, 262, i * r + 4, 750, 66, '#ffa21c', 'Consolas', 1, 1), T(l.b, 262, i * r + 66, 750, 56, '#ffa21c', 'Consolas', 1, 1)])); }
{ // loghi e numeri della vettura, cartello della fermata
  const o = []; o.push(R(0, 0, 512, 192, '#164c9c'), P([[52, 20], [484, 20], [460, 172], [28, 172]], '#ffffff'), P([[60, 27], [475, 27], [453, 165], [38, 165]], '#164c9c'), T('anm', 60, 18, 392, 146, '#ffffff', 'Trebuchet MS', 0, 1)); for (let i = 0; i < 4; i++) o.push(R(0, 192 + i * 80, 512, 80, '#e9e9e6'), T('C' + (301 + i * 37), 20, 196 + i * 80, 472, 72, '#1b4f9f', 'Arial', 1, 1));
  o.push(R(512, 0, 512, 512, '#164c9c'), R(512, 330, 512, 182, '#f1f1ee'), P([[560, 34], [980, 34], [960, 170], [540, 170]], '#ffffff'), P([[567, 41], [972, 41], [953, 163], [548, 163]], '#164c9c'), T('anm', 560, 30, 380, 132, '#ffffff', 'Trebuchet MS', 0, 1), T('FERMATA', 530, 200, 476, 100, '#ffffff', 'Arial', 1, 1), T('5  156  158', 530, 344, 476, 78, '#164c9c', 'Arial', 1, 1), T('176  254', 530, 424, 476, 78, '#164c9c', 'Arial', 1, 1)); img('ab_loghi', 1024, 512, '#164c9c', o); }
{ const w = 512, h = 128; img('pb_targa', w, h, '#f2f2ee', [R(0, 0, 46, h, '#1c4aa0'), R(w - 46, 0, 46, h, '#1c4aa0'), T('I', 8, 62, 30, 38, '#ffffff'), T('FF 736SM', 62, 16, w - 124, h - 32, '#15161a', 'Arial', 1, 1)]); }

fs.writeFileSync(path.join(D, 'voci.json'), JSON.stringify(V)); const ps = path.join(D, 'disegna.ps1'); fs.writeFileSync(ps, '\ufeff' + `Add-Type -AssemblyName System.Drawing
$v = Get-Content -Raw -Encoding UTF8 '${path.join(D, 'voci.json')}' | ConvertFrom-Json
function Col($h) { [System.Drawing.ColorTranslator]::FromHtml($h) }
foreach ($i in $v) {
  $b = New-Object System.Drawing.Bitmap([int]$i.w, [int]$i.h, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'; $g.Clear((Col $i.fondo))
  foreach ($o in $i.op) {
    $p = New-Object System.Drawing.SolidBrush((Col $o.c))
    if ($o.k -eq 'r') { $g.FillRectangle($p, [single]$o.x, [single]$o.y, [single]$o.w, [single]$o.h) }
    elseif ($o.k -eq 'p') { $q = @(); for ($n = 0; $n -lt $o.p.Count; $n += 2) { $q += New-Object System.Drawing.PointF([single]$o.p[$n], [single]$o.p[$n + 1]) }; $g.FillPolygon($p, [System.Drawing.PointF[]]$q) }
    else {
      $path = New-Object System.Drawing.Drawing2D.GraphicsPath; $f = New-Object System.Drawing.FontFamily($o.font); $s = [int]$o.stile; if (-not $f.IsStyleAvailable($s)) { $s = 0; if (-not $f.IsStyleAvailable(0)) { $s = 1 } }
      $path.AddString([string]$o.t, $f, $s, 100, (New-Object System.Drawing.PointF(0, 0)), [System.Drawing.StringFormat]::GenericTypographic); $r = $path.GetBounds()
      $k = [Math]::Min($o.w / $r.Width, $o.h / $r.Height); $kx = $k; if ($o.w / $r.Width -gt $k) { $kx = [Math]::Min($o.w / $r.Width, $k * 1.12) }
      $m = New-Object System.Drawing.Drawing2D.Matrix; $m.Translate([single]($o.x + ($o.w - $r.Width * $kx) / 2), [single]($o.y + ($o.h - $r.Height * $k) / 2)); $m.Scale([single]$kx, [single]$k); $m.Translate(-$r.X, -$r.Y); $path.Transform($m); $g.FillPath($p, $path); $path.Dispose()
    }
    $p.Dispose()
  }
  $g.Dispose(); $b.Save('${D}\\' + $i.nome + '.grezza.png', [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
}
`);
const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps], { encoding: 'utf8' }); if (r.status !== 0 || r.stderr.trim()) { console.log(r.stderr.slice(0, 1500)); process.exit(1); }
for (const i of V) { const g = path.join(D, i.nome + '.grezza.png'), q = leggi(g); if (i.nome === 'ab_tabella') for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) if (x % 5 === 0 || y % 5 === 0) for (let e = 0; e < 3; e++) q.d[(y * q.w + x) * 3 + e] = q.d[(y * q.w + x) * 3 + e] * .25 | 0; fs.writeFileSync(path.join(D, i.nome + '.png'), png(q.w, q.h, 3, q.d)); fs.rmSync(g); }
console.log('disegni:', V.map(i => `${i.nome} ${i.w}x${i.h}`).join(', '));
