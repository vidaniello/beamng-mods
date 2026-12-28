-- Citta' viva: auto e scooter in sosta veri vicino al giocatore, traffico, scooter in marcia, autobus ANM e luci dei semafori per la mappa "@LIVELLO@".
-- Le auto in sosta lontane sono pezzi ripetuti non solidi (forest); quelle vicine vengono scambiate con veicoli veri presi da una riserva: in parte
-- quelli del gioco (simple_traffic), in parte i nostri leggeri (vehicles/auto_sosta), che costano poco e cosi' bastano per tutte quelle che si possono toccare.
-- La posa segue gameplay/sites/parkingSpot.lua. Le copie si tolgono e si ricreano come in editor/toolUtilities/foliageScatter.lua (lift, relay):
-- core/dynamicProps.lua conserva i pezzi e li manda tutti nello stesso punto sotto terra, e cosi' il gioco dopo qualche minuto si chiude.

local M = {}

local logTag = 'cittaViva'
local LIVELLO = '@LIVELLO@'
local FILE_SCELTE = 'settings/cittaViva.json'
local FILE_DIARIO = 'settings/cittaViva_diario.txt'

local min, max, abs, floor, sqrt, random, exp = math.min, math.max, math.abs, math.floor, math.sqrt, math.random, math.exp

local fase = 'spenta' -- spenta, attesa, riserva, accesa
local attesa = 0
local scelte = nil -- {auto, leggere, traffico, camion, bus, scooter, veri}
local dati = nil
local griglia = {} -- celle da 32 m con gli indici delle auto in sosta
local LATO = 32

local giraZ = quat(0, 0, 1, 0)
local su = vec3(0, 0, 1)

local fuoco = {pos = vec3(), vel = vec3(), id = -1}
local avvisi = {}

---------------------------------------------------------------- diario ----
-- Una riga ogni cinque secondi, chiudendo il file ogni volta: se il gioco si chiude da solo, l'ultima riga dice com'era la situazione.
local conta = {tolte = 0, rimesse = 0, mancate = 0, scambi = 0, cadute = 0, fermate = 0}
local orologioDiario, fotogrammi = 0, 0

local function scrivi(testo, modo)
  pcall(function()
    local f = io.open(FILE_DIARIO, modo or 'a')
    if not f then return end
    f:write(os.date('%d/%m %H:%M:%S ') .. testo .. '\n')
    f:close()
  end)
end

local function accorciaDiario()
  pcall(function()
    local f = io.open(FILE_DIARIO, 'r')
    if not f then return end
    local t = f:read('*a') or ''
    f:close()
    if #t < 300000 then return end
    f = io.open(FILE_DIARIO, 'w')
    if f then f:write(t:sub(-100000)); f:close() end
  end)
end

local function memoria() -- GB liberi nel PC, GB usati dal gioco
  local libera, usata
  pcall(function()
    local m = Engine.Platform.getMemoryInfo()
    libera, usata = m.availableBytes / 1073741824, m.processPhysUsed / 1073741824
  end)
  return libera, usata
end

local function avviso(chiave, testo) -- ogni problema si scrive una volta sola nel registro
  if avvisi[chiave] then return end
  avvisi[chiave] = true
  log('W', logTag, testo)
  scrivi('ATTENZIONE ' .. testo)
end

---------------------------------------------------------------- scelte ----
local function nuclei()
  local n = 4
  pcall(function() n = Engine.Platform.getCPUInfo().coresPhysical or 4 end)
  return n
end

local function scelteBase()
  local n, m = nuclei(), memoria() or 16
  -- leggere: non scendono mai sotto quelle che servono attorno al giocatore, altrimenti si passa attraverso le auto
  return {auto = m < 3 and 0 or min(clamp(n, 4, 8), floor(m * 1.5)), leggere = m < 2 and 20 or clamp(n * 4, 24, 32), traffico = min(clamp(floor(n * 1.6), 5, 16), max(4, floor(m * 2))), camion = 1, bus = m < 3 and 1 or 2, scooter = 28, veri = min(clamp(n, 4, 8), max(3, floor(m * 2)))}
end

local function leggiScelte()
  local s = scelteBase()
  local f = jsonReadFile(FILE_SCELTE)
  if type(f) == 'table' then
    for k, v in pairs(s) do
      if type(f[k]) == 'number' then s[k] = floor(f[k]) end
    end
  end
  return s
end

---------------------------------------------------------------- auto in sosta ----
local riserva = {} -- [id veicolo] = {modello, auto (indice) o nil, pronta, scarto}
local perModello = {} -- [modello] = {id, ...}: prima le auto del gioco, poi le leggere
local nascosta = {} -- [indice auto] = descrizione della copia tolta, per ricrearla uguale
local senzaCopia = {} -- auto la cui copia non si trova: si lasciano stare
local daRimettere = {} -- auto spostate dal giocatore: la copia torna solo quando e' lontano
local daCreare = {}
local orologioScambio = 0
local orologioCrea = 0
local DENTRO = 62 -- raggio entro cui le auto in sosta devono essere vere
local TROPPO = 85 -- oltre questa distanza un'auto vera torna in riserva

local function cella(x, y) return floor(x / LATO) * 4096 + floor(y / LATO) end

local function preparaGriglia()
  table.clear(griglia)
  for i, a in ipairs(dati.auto) do
    local k = cella(a[3], a[4])
    local g = griglia[k]
    if not g then g = {}; griglia[k] = g end
    g[#g + 1] = i
  end
end

local function foresta()
  local f = core_forest and core_forest.getForestObject()
  return f and f:getData()
end

local posItem = vec3()
local function colonna(m, k) local c = m:getColumn(k) return vec3(c.x, c.y, c.z) end

-- Toglie dalla foresta il pezzo che sta in quel punto e ne restituisce la descrizione.
-- Il pezzo dato dal gioco non si conserva mai: dopo qualsiasi modifica alla foresta quel riferimento non vale piu'.
local function togliItem(x, y, z, sigla, entro)
  local F = foresta()
  if not F then return nil end
  posItem:set(x, y, z)
  local lista = F:getItemsCircle(posItem, entro)
  if not lista then return nil end
  local scelto, dist = nil, entro + 0.1
  for _, item in ipairs(lista) do
    local d = item:getData()
    local nome = d and d:getName() or ''
    if nome:sub(1, 3) == sigla then
      local s = item:getPosition():distance(posItem)
      if s < dist then scelto, dist = item, s end
    end
  end
  if not scelto then
    conta.mancate = conta.mancate + 1
    return nil
  end
  local m = scelto:getTransform()
  local n = {dati = scelto:getData(), scala = scelto:getScale(), c0 = colonna(m, 0), c1 = colonna(m, 1), c2 = colonna(m, 2), c3 = colonna(m, 3)}
  F:removeItem(scelto)
  conta.tolte = conta.tolte + 1
  return n
end

local function rimettiItem(n) -- ricrea la copia dov'era
  local F = foresta()
  if not F or not n then return end
  local m = MatrixF(true)
  m:setColumn(0, n.c0)
  m:setColumn(1, n.c1)
  m:setColumn(2, n.c2)
  m:setColumn(3, n.c3)
  F:createNewItem(n.dati, m, n.scala)
  conta.rimesse = conta.rimesse + 1
end

local function nascondi(i) -- toglie la copia da guardare
  if nascosta[i] then return true end
  local a = dati.auto[i]
  nascosta[i] = togliItem(a[3], a[4], a[5], 'pa_', 0.9)
  if not nascosta[i] and foresta() then senzaCopia[i] = true end
  return nascosta[i] ~= nil
end

local function mostra(i)
  local n = nascosta[i]
  nascosta[i] = nil
  if n then rimettiItem(n) end
end

local function vernice(c)
  local v = dati.colori[c + 1] or dati.colori[1]
  return createVehiclePaint({x = v[1], y = v[2], z = v[3], w = 1}, {v[4], v[5], 1, 0.03})
end

local p1, p2, p3, p4, scarto = vec3(), vec3(), vec3(), vec3(), vec3()
local function posaVerso(veh, cx, cy, cz, davanti, alto) -- cx, cy: centro dell'ingombro; cz: dove poggiano le gomme
  local rot = quatFromDir(davanti, alto)
  local oobb = veh:getSpawnWorldOOBB()
  p1:set(oobb:getPoint(0)); p2:set(oobb:getPoint(3)); p3:set(oobb:getPoint(4)); p4:set(oobb:getPoint(1))
  local xv, yv, zv = p2 - p1, p1 - p3, p4 - p1
  local larga, lunga = xv:length(), yv:length()
  if larga < 0.3 or lunga < 1 then return false end
  xv:normalize(); yv:normalize(); zv:normalize()
  scarto:set(veh:getPositionXYZ())
  scarto:setSub(p1)
  local lx, ly, lz = xv:dot(scarto), yv:dot(scarto), zv:dot(scarto)
  local X, Y, Z = rot * vec3(1, 0, 0), rot * vec3(0, 1, 0), rot * vec3(0, 0, 1)
  local P = vec3(cx, cy, cz) - X * (larga * 0.5) + Y * (lunga * 0.5) + X * lx + Y * ly + Z * (lz + 0.03)
  local R = giraZ * rot -- nel gioco si applica prima il fattore di sinistra: mezzo giro sul posto, poi la posa
  veh:setPositionRotation(P.x, P.y, P.z, R.x, R.y, R.z, R.w)
  veh:resetBrokenFlexMesh()
  veh:autoplace(false)
  return true
end

local function posa(veh, a) -- mette il veicolo esattamente dove stava la copia
  local q = quat(a[6], a[7], a[8], a[9])
  return posaVerso(veh, a[3], a[4], a[5], q * vec3(0, -1, 0), q * vec3(0, 0, 1))
end

local function assegna(id, i)
  local r, veh = riserva[id], getObjectByID(id)
  if not r or not veh then return false end
  nascondi(i) -- se la copia non si trova l'auto vera ci va lo stesso: meglio due immagini sovrapposte che un'auto da attraversare
  veh:setActive(1)
  local ok, fatto = pcall(posa, veh, dati.auto[i])
  if not ok or not fatto then
    avviso('posa', 'posa non riuscita: ' .. tostring(fatto))
    veh:setActive(0)
    mostra(i)
    return false
  end
  local colore = dati.auto[i][2]
  if r.colore ~= colore then
    r.colore = colore
    local v = vernice(colore)
    for k = 1, 3 do pcall(core_vehicle_manager.liveUpdateVehicleColors, id, veh, k, v) end
  end
  if not r.leggera then veh:queueLuaCommand('electrics.setIgnitionLevel(0) mapmgr.disableTracking()') end
  r.auto = i
  r.eta = 0
  r.mossa = false
  conta.scambi = conta.scambi + 1
  dati.occupata[i] = id
  return true
end

local function libera(id, spostata)
  local r = riserva[id]
  if not r or not r.auto then return end
  local i, veh = r.auto, getObjectByID(id)
  r.auto = nil
  r.mossa = false
  dati.occupata[i] = nil
  if veh then
    veh:resetBrokenFlexMesh()
    veh:setActive(0)
  end
  if spostata then daRimettere[i] = true else mostra(i) end
end

local function riparti2(quante) -- divide un numero fra i modelli secondo quanto sono frequenti in strada, almeno uno per ciascuno se bastano
  local tot, l, dati_ = 0, {}, dati.modelli
  for _, m in ipairs(dati_) do tot = tot + m.quante end
  for k, m in ipairs(dati_) do
    local n = floor(quante * m.quante / tot + 0.5)
    if quante >= #dati_ and n < 1 then n = 1 end
    for _ = 1, n do l[#l + 1] = k end
  end
  return l
end

local function creaRiserva()
  daCreare = {}
  for _, k in ipairs(riparti2(scelte.auto)) do daCreare[#daCreare + 1] = {k = k} end
  if scelte.leggere > 0 and dati.modelli[1].leggera then
    for _, k in ipairs(riparti2(scelte.leggere)) do daCreare[#daCreare + 1] = {k = k, leggera = true} end -- in fondo alla lista: si creano per prime
  end
end

local aspettaMemoria = 0
local function poca(soglia, cosa) -- memoria finita: si aspetta e si riprova, non si rinuncia
  local l = memoria()
  if not l or l >= soglia then return false end
  avviso('memoria' .. cosa, string.format('memoria quasi finita (%.1f GB liberi): aspetto a creare %s', l, cosa))
  aspettaMemoria = 6
  return true
end

local function nuovoVeicolo(modello, config, nome, altro)
  local p = vec3(fuoco.pos.x + random(-40, 40), fuoco.pos.y + random(-40, 40), fuoco.pos.z + 90 + random() * 60)
  local o = {config = config, pos = p, rot = quat(0, 0, 0, 1), autoEnterVehicle = false, canSpawnAnotherVehicleCheck = false, vehicleName = nome}
  for k, v in pairs(altro or {}) do o[k] = v end
  local ok, veh = pcall(core_vehicles.spawnNewVehicle, modello, o)
  if not ok or not veh then
    avviso('crea' .. modello .. config, 'veicolo non creato: ' .. modello .. ' ' .. tostring(config) .. ' ' .. tostring(veh))
    return nil
  end
  veh.uiState = 0
  veh.playerUsable = false
  veh:setDynDataFieldbyName('ignoreTraffic', 0, 'true')
  if gameplay_walk then pcall(gameplay_walk.addVehicleToBlacklist, veh:getId()) end
  return veh
end

local numero = 0
local function creaUno()
  local c = daCreare[#daCreare]
  if not c or poca(c.leggera and 0.5 or 1.5, c.leggera and 'le auto in sosta' or 'altre auto in sosta') then return end
  table.remove(daCreare)
  local m = dati.modelli[c.k]
  numero = numero + 1
  local veh = nuovoVeicolo(c.leggera and 'auto_sosta' or 'simple_traffic', c.leggera and m.leggera or m.config, 'sosta_viva_' .. numero, {paint = vernice(0), paint2 = vernice(0), paint3 = vernice(0)})
  if not veh then
    if c.leggera and #daCreare < 24 then table.insert(daCreare, 1, {k = c.k}) end -- la leggera non si riesce a creare: al suo posto una del gioco
    return
  end
  local id = veh:getId()
  veh:setDynDataFieldbyName('isParked', 0, 'true')
  riserva[id] = {modello = c.k, eta = 0, pronta = false, colore = 0, leggera = c.leggera}
  perModello[c.k] = perModello[c.k] or {}
  if c.leggera then table.insert(perModello[c.k], id) else table.insert(perModello[c.k], 1, id) end
end

local function toltaDalGioco(id) -- veicolo sparito: la copia torna quando il giocatore e' lontano
  local r = riserva[id]
  if not r then return end
  if r.auto and dati then
    dati.occupata[r.auto] = nil
    daRimettere[r.auto] = true
  end
  riserva[id] = nil
  local l = perModello[r.modello]
  for i, v in ipairs(l or {}) do if v == id then table.remove(l, i) break end end
end

local veicoli = {} -- veicoli in movimento attorno al giocatore, lui compreso
local function ingombro(x, y) -- c'e' gia' qualcuno in quel posto? due veicoli uno dentro l'altro fanno impazzire la fisica
  for _, o in ipairs(veicoli) do
    local dx, dy = x - o.pos.x, y - o.pos.y
    local q = o.dirVec
    if q and dx * dx + dy * dy < 64 and abs(dx * q.x + dy * q.y) < 5.5 and abs(dx * q.y - dy * q.x) < 1.9 then return true end
  end
  for _, r in pairs(riserva) do
    if r.mossa then
      local dx, dy = x - r.x, y - r.y
      if dx * dx + dy * dy < 16 then return true end
    end
  end
  return false
end

local function qualunque(d) -- a due passi e senza un'auto dello stesso modello: meglio un modello diverso che un'auto da attraversare
  local lontana, quanto = nil, max(40, d + 20)
  for id, r in pairs(riserva) do
    if r.pronta and not r.auto then return id end
    if r.auto and not r.mossa then
      local a = dati.auto[r.auto]
      local dx, dy = a[3] - fuoco.pos.x, a[4] - fuoco.pos.y
      local l = sqrt(dx * dx + dy * dy)
      if l > quanto then lontana, quanto = id, l end
    end
  end
  return lontana
end

local vicine = {}
local scoperte = 0 -- auto finte rimaste entro 26 m
local function scambia(dt)
  -- 1. auto vere ormai lontane, o distrutte
  for id, r in pairs(riserva) do
    r.eta = r.eta + dt
    if not getObjectByID(id) then
      toltaDalGioco(id)
    elseif not r.pronta then
      local veh = getObjectByID(id)
      if veh and r.eta > 0.8 then
        r.pronta = true
        veh:setActive(0)
      end
    elseif r.auto then
      local a = dati.auto[r.auto]
      local x, y = be:getObjectPositionXYZ(id)
      local dx, dy = x - a[3], y - a[4]
      local mossa = dx * dx + dy * dy > 9 or (r.eta > 3 and dx * dx + dy * dy > 4.5)
      r.mossa, r.x, r.y = mossa, x, y
      local gx, gy = x - fuoco.pos.x, y - fuoco.pos.y
      local d = sqrt(gx * gx + gy * gy)
      if d > (mossa and 140 or TROPPO) then libera(id, mossa) end
    end
  end
  for i in pairs(daRimettere) do
    local a = dati.auto[i]
    local dx, dy = a[3] - fuoco.pos.x, a[4] - fuoco.pos.y
    if dx * dx + dy * dy > 62500 then daRimettere[i] = nil; mostra(i) end
  end

  -- 2. auto in sosta attorno al giocatore e lungo la sua corsa
  local vx, vy = fuoco.vel.x, fuoco.vel.y
  local v = sqrt(vx * vx + vy * vy)
  local anticipo = min(v * 1.8, 60)
  local ax, ay = fuoco.pos.x, fuoco.pos.y
  if v > 1 then ax, ay = ax + vx / v * anticipo, ay + vy / v * anticipo end
  table.clear(vicine)
  local cx, cy = (fuoco.pos.x + ax) / 2, (fuoco.pos.y + ay) / 2
  local raggio = DENTRO + anticipo / 2
  local n = math.ceil(raggio / LATO)
  local ci, cj = floor(cx / LATO), floor(cy / LATO)
  for i = ci - n, ci + n do
    for j = cj - n, cj + n do
      local g = griglia[i * 4096 + j]
      if g then
        for _, k in ipairs(g) do
          if not daRimettere[k] then
            local a = dati.auto[k]
            local dx, dy = a[3] - fuoco.pos.x, a[4] - fuoco.pos.y
            local ex, ey = a[3] - ax, a[4] - ay
            local d = min(sqrt(dx * dx + dy * dy), sqrt(ex * ex + ey * ey) + anticipo * 0.35)
            if d < DENTRO then vicine[#vicine + 1] = {k, d} end
          end
        end
      end
    end
  end
  table.sort(vicine, function(p, q) return p[2] < q[2] end)

  -- 3. pochi scambi per volta, partendo dalle piu' vicine; di piu' se ce n'e' una ancora finta a portata di mano
  local fatti = 0
  scoperte = 0
  for _, c in ipairs(vicine) do
    if c[2] < 26 and not dati.occupata[c[1]] then scoperte = scoperte + 1 end
  end
  local massimo = scoperte > 0 and 4 or 2
  for _, c in ipairs(vicine) do
    if fatti >= massimo then break end
    local i, d = c[1], c[2]
    if not dati.occupata[i] and not ingombro(dati.auto[i][3], dati.auto[i][4]) then
      local lista = perModello[dati.auto[i][1] + 1]
      local colore = dati.auto[i][2]
      local scelto, peggio, libero = nil, d + 12, nil
      for _, id in ipairs(lista or {}) do
        local r = riserva[id]
        if r and r.pronta then
          if not r.auto then -- libera: meglio se ha gia' il colore giusto
            if not libero or r.colore == colore then libero = id end
            if r.colore == colore then break end
          else
            local a = dati.auto[r.auto]
            local x, y = be:getObjectPositionXYZ(id)
            local mx, my = x - a[3], y - a[4]
            local gx, gy = x - fuoco.pos.x, y - fuoco.pos.y
            local dist = sqrt(gx * gx + gy * gy)
            if mx * mx + my * my < 4.5 and dist > peggio and dist > 25 then scelto, peggio = id, dist end
          end
        end
      end
      scelto = libero or scelto
      if not scelto and d < 16 then scelto = qualunque(d) end
      if scelto then
        if riserva[scelto].auto then libera(scelto, false) end
        if assegna(scelto, i) then fatti = fatti + 1 end
      end
    end
  end
end

---------------------------------------------------------------- scooter ----
local scooter = {}
local veri = {} -- [id] = {variante, pronta, eta, di = scooter o nil}: scooter del gioco che prendono il posto di quelli vicini
local mappa = nil
local archi = {} -- celle da 64 m con gli archi percorribili {a, b}
local gruppo = nil
local LA = 64

local function preparaArchi()
  mappa = map and map.getMap()
  table.clear(archi)
  local n = 0
  if not mappa or not mappa.nodes then return 0 end
  for a, na in pairs(mappa.nodes) do
    for b, link in pairs(na.links or {}) do
      local nb = mappa.nodes[b]
      if nb and (link.drivability or 1) > 0.45 and link.type ~= 'private' then
        for _, c in ipairs({{a, b}, {b, a}}) do
          if not link.oneWay or link.inNode == c[1] then
            local k = floor((na.pos.x + nb.pos.x) / 2 / LA) * 4096 + floor((na.pos.y + nb.pos.y) / 2 / LA)
            local g = archi[k]
            if not g then g = {}; archi[k] = g end
            g[#g + 1] = c
            n = n + 1
          end
        end
      end
    end
  end
  return n
end

local function legame(a, b)
  local n = mappa.nodes[a]
  local m = mappa.nodes[b]
  return n and m and (n.links[b] or m.links[a])
end

local function prossimo(a, b) -- strada scelta dopo il nodo b, arrivando da a: meglio dritto, mai contromano
  local nb, na = mappa.nodes[b], mappa.nodes[a]
  if not nb or not na then return nil end
  local dx, dy = nb.pos.x - na.pos.x, nb.pos.y - na.pos.y
  local l = sqrt(dx * dx + dy * dy) + 1e-6
  local tot, scelto = 0, nil
  for c, link in pairs(nb.links or {}) do
    if c ~= a and (link.drivability or 1) > 0.45 and link.type ~= 'private' and (not link.oneWay or link.inNode == b) then
      local nc = mappa.nodes[c]
      if nc then
        local ex, ey = nc.pos.x - nb.pos.x, nc.pos.y - nb.pos.y
        local cos = (dx * ex + dy * ey) / l / (sqrt(ex * ex + ey * ey) + 1e-6)
        local peso = cos > 0.6 and 5 or cos > -0.3 and 2 or 0.15
        tot = tot + peso
        if random() * tot < peso then scelto = c end
      end
    end
  end
  return scelto
end

local function riparti(s, lontano) -- nuovo punto di partenza attorno al giocatore, fuori dalla vista immediata
  for _ = 1, 14 do
    local ang, r = random() * 6.2832, (lontano and 95 or 40) + random() * 120
    local x, y = fuoco.pos.x + fuoco.vel.x * 3 + math.cos(ang) * r, fuoco.pos.y + fuoco.vel.y * 3 + math.sin(ang) * r
    local g = archi[floor(x / LA) * 4096 + floor(y / LA)]
    if g then
      local c = g[random(#g)]
      local n1, n2 = mappa.nodes[c[1]], mappa.nodes[c[2]]
      if n1 and n2 then
        local d = vec3(n2.pos) - vec3(n1.pos)
        local L = d:length()
        if L > 3 then
          d:normalize()
          s.a, s.b, s.c = c[1], c[2], prossimo(c[1], c[2])
          s.pos = vec3(n1.pos) + d * (L * random() * 0.8)
          s.dir = vec3(d.x, d.y, 0)
          s.dir:normalize()
          s.v = 4 + random() * 4
          s.stato = 'marcia'
          s.t = 0
          s.piega = 0
          s.lat = 0
          s.sposta = 0
          s.indole = 0.9 + random() * 0.45
          s.rispetta = random() < 0.9
          return true
        end
      end
    end
  end
  s.stato = 'fermo'
  s.t = 0
  return false
end

local function creaScooter()
  if #dati.scooter == 0 or scelte.scooter < 1 then return end
  gruppo = createObject('SimGroup')
  gruppo:registerObject('cittaVivaScooter')
  gruppo.canSave = false
  for i = 1, scelte.scooter do
    local o = createObject('TSStatic')
    o:setField('shapeName', 0, dati.scooter[(i - 1) % #dati.scooter + 1])
    o:setField('collisionType', 0, 'None')
    o:setField('decalType', 0, 'None')
    o.canSave = false
    o.hidden = true
    o:registerObject(Sim.getUniqueName('scooter_vivo'))
    if simObjectExists(o) then
      gruppo:addObject(o)
      local s = {id = o:getId(), stato = 'fermo', t = 0, variante = (i - 1) % #dati.scooter + 1}
      scooter[#scooter + 1] = s
      riparti(s, false)
    end
  end
end

local function leggiVeicoli() -- veicoli in movimento: giocatore e traffico
  table.clear(veicoli)
  for id, o in pairs(map.objects or {}) do
    if o.pos and not riserva[id] and not veri[id] then
      local dx, dy = o.pos.x - fuoco.pos.x, o.pos.y - fuoco.pos.y
      if dx * dx + dy * dy < 90000 then veicoli[#veicoli + 1] = o end
    end
  end
end

---------------------------------------------------------------- scooter veri ----
-- Entro una sessantina di metri lo scooter mosso dal plugin passa il testimone a un veicolo vero (vehicles/scooter_napoli): stessa strada, ma con peso,
-- equilibrio e urti della fisica del gioco (lua/vehicle/controller/scooterVivo.lua).
local orologioVeri = 0
local davanti, alto = vec3(), vec3(0, 0, 1)

local function ordina(veh, nome, x, y, z, v) veh:queueLuaCommand(string.format("controller.getControllerSafe('scooterVivo').%s(%.2f,%.2f,%.2f,%.2f)", nome, x, y, z, v)) end

local function lasciaVero(s, spento) -- lo scooter torna a essere mosso dal plugin (o sparisce, se era caduto)
  local id = s.veicolo
  local r, veh = veri[id], getObjectByID(id)
  s.veicolo = nil
  s.lancio = nil
  if r then r.di = nil end
  if veh then veh:resetBrokenFlexMesh(); veh:setActive(0) end
  if spento then s.stato = 'fermo'; s.t = 0 else s.piega = 0; s.verso = 1 end
end

local function prendiVero(s, id)
  local r, veh = veri[id], getObjectByID(id)
  if not r or not veh then return false end
  local d = dati.scooterVeri[r.variante]
  davanti:set(s.dir.x, s.dir.y, 0)
  veh:setActive(1)
  local ok, fatto = pcall(posaVerso, veh, s.pos.x - s.dir.x * d.cy, s.pos.y - s.dir.y * d.cy, s.pos.z, davanti, alto)
  if not ok or not fatto then
    avviso('posascooter', 'scooter vero non messo in strada: ' .. tostring(fatto))
    veh:setActive(0)
    return false
  end
  r.di = s
  s.veicolo = id
  s.lancio = 3 -- fra tre fotogrammi gli si da' la velocita': prima il gioco finisce di spostarlo
  s.ordine = 0
  s.piega = 0
  return true
end

local function scambiaScooter(dt)
  for id, r in pairs(veri) do
    r.eta = r.eta + dt
    local veh = getObjectByID(id)
    if not veh then
      if r.di then r.di.veicolo = nil; r.di.stato = 'fermo'; r.di.t = 0 end
      veri[id] = nil
    elseif not r.pronta and r.eta > 0.8 then
      r.pronta = true
      veh:setActive(0)
    end
  end
  for _, s in ipairs(scooter) do
    if s.stato == 'marcia' and not s.veicolo and s.pos and s.v then
      local dx, dy = s.pos.x - fuoco.pos.x, s.pos.y - fuoco.pos.y
      local d = sqrt(dx * dx + dy * dy)
      if d < 62 and d > 7 then
        local uguale, altro = nil, nil
        for id, r in pairs(veri) do
          if r.pronta and not r.di then if r.variante == s.variante then uguale = id break else altro = id end end
        end
        local id = uguale or (d > 48 and altro) -- con un altro modello solo da lontano, dove il cambio non si nota
        if id and prendiVero(s, id) then break end -- uno per volta
      end
    end
  end
end

local function leggiVero(s, dt) -- posizione e assetto dal veicolo; restituisce false se non c'e' piu'
  local veh = getObjectByID(s.veicolo)
  if not veh then s.veicolo = nil; s.stato = 'fermo'; s.t = 0 return false end
  local x, y, z = be:getObjectPositionXYZ(s.veicolo)
  local vx, vy = be:getObjectVelocityXYZ(s.veicolo)
  local hx, hy = veh:getDirectionVectorXYZ()
  local _, _, uz = veh:getDirectionVectorUpXYZ()
  local d = dati.scooterVeri[veri[s.veicolo].variante]
  local l = sqrt(hx * hx + hy * hy) + 1e-6
  hx, hy = hx / l, hy / l
  s.dir:set(hx, hy, 0)
  s.pos:set(x - hx * d.mezzo, y - hy * d.mezzo, z - d.raggio) -- il punto di riferimento e' il mozzo davanti
  s.v = max(0, vx * hx + vy * hy)
  if s.lancio then
    s.lancio = s.lancio - 1
    if s.lancio <= 0 then
      s.lancio = nil
      local v = s.vl or 6
      pcall(function() veh:applyClusterVelocityScaleAdd(veh:getRefNodeId(), 0, hx * v, hy * v, 0) end)
      ordina(veh, 'parti', x + hx * 8, y + hy * 8, z, v)
      s.eta = 0
    end
    s.v = s.vl or 6
    return true
  end
  s.eta = (s.eta or 0) + dt
  if uz < 0.55 and s.eta > 0.4 then
    s.stato = 'terra'
    s.t = 0
    conta.cadute = conta.cadute + 1
  end
  return true
end

local semNodi = nil
local bersaglio, tasta, inclina = vec3(), vec3(), vec3()
local function vela(s, o, nascosto) -- cambia la visibilita' solo quando serve
  if s.velato ~= nascosto then s.velato = nascosto; o.hidden = nascosto end
end

local function muovi(s, dt, salti)
  local o = scenetree.findObjectById(s.id)
  if not o then return end
  s.t = s.t + dt
  local gx, gy = 0, 0
  if s.pos then gx, gy = s.pos.x - fuoco.pos.x, s.pos.y - fuoco.pos.y end
  local lontano = sqrt(gx * gx + gy * gy)

  if s.stato == 'fermo' then
    vela(s, o, true)
    if s.t > 2 then riparti(s, true) end
    return
  end

  if s.veicolo then
    vela(s, o, true)
    if dt > 0 and not leggiVero(s, dt) then return end
    if s.stato == 'terra' then -- a terra: resta li' finche' il giocatore non si allontana
      if s.t > 10 and lontano > 75 or lontano > 200 then lasciaVero(s, true) end
      return
    end
    if lontano > 85 and not s.lancio then lasciaVero(s, false) end
  end

  if s.stato == 'caduto' then -- urtato: cade di lato e striscia
    s.vel:setScaled(exp(-1.9 * dt))
    s.pos:setAdd(s.vel * dt)
    s.piega = min(1.45, s.piega + dt * 3.6)
    s.gira = (s.gira or 0) * exp(-2.5 * dt)
    local c, k = math.cos(s.gira * dt), math.sin(s.gira * dt)
    s.dir:set(s.dir.x * c - s.dir.y * k, s.dir.x * k + s.dir.y * c, 0)
    if s.t > 12 and lontano > 70 then s.stato = 'fermo'; s.t = 0 return end
  else
    local n1, n2 = mappa.nodes[s.a], mappa.nodes[s.b]
    local link = n1 and n2 and legame(s.a, s.b)
    if not link or lontano > 330 then if s.veicolo then lasciaVero(s, true) else riparti(s, true) end return end
    local ex, ey = n2.pos.x - n1.pos.x, n2.pos.y - n1.pos.y
    local L = sqrt(ex * ex + ey * ey) + 1e-6
    ex, ey = ex / L, ey / L
    local t = (s.pos.x - n1.pos.x) * ex + (s.pos.y - n1.pos.y) * ey
    if t > L - 1 then
      salti = (salti or 0) + 1
      if not s.c or salti > 6 then if s.veicolo then lasciaVero(s, true) else riparti(s, true) end return end -- tratti cortissimi in cerchio: senza questo limite non se ne esce
      s.a, s.b = s.b, s.c
      s.c = prossimo(s.a, s.b)
      return muovi(s, 0, salti)
    end
    -- posizione di lato: a destra della propria corsia, spostata se c'e' un ostacolo
    local raggio = ((n1.radius or 3) + (n2.radius or 3)) / 2
    local base = link.oneWay and raggio * 0.35 or raggio * 0.55
    local limite = min(link.speedLimit or 9, 13) * s.indole
    local vv = limite
    local meta = 0
    local dx, dy = s.dir.x, s.dir.y
    for _, v in ipairs(veicoli) do
      local rx, ry = v.pos.x - s.pos.x, v.pos.y - s.pos.y
      local av, lato = rx * dx + ry * dy, rx * dy - ry * dx -- lato > 0: il veicolo sta a destra
      local vel = v.vel and (v.vel.x * dx + v.vel.y * dy) or 0
      if av > -1 and av < 5 + s.v * 1.5 and abs(lato) < 1.75 then
        meta = lato >= 0 and -1.9 or 1.5
        if abs(lato) < 1.35 then vv = min(vv, max(0, vel) + max(0, av - 4.2) * 0.9) end
      end
      -- urto
      if not s.veicolo and abs(av) < 3.4 and abs(lato) < 3.4 and v.dirVec then
        local qx, qy = v.dirVec.x, v.dirVec.y
        local la, lb = abs(rx * qx + ry * qy), abs(rx * qy - ry * qx)
        if la < 2.6 and lb < 1.15 then
          local wx, wy = (v.vel and v.vel.x or 0) - dx * s.v, (v.vel and v.vel.y or 0) - dy * s.v
          if wx * wx + wy * wy > 9 then
            s.stato = 'caduto'
            s.t = 0
            s.vel = vec3((v.vel and v.vel.x or 0) * 0.8 + dx * s.v * 0.3, (v.vel and v.vel.y or 0) * 0.8 + dy * s.v * 0.3, 0)
            s.verso = lato >= 0 and -1 or 1
            s.gira = (random() - 0.5) * 7
            return
          end
        end
      end
    end
    -- semaforo rosso o giallo sul tratto
    local sg = semNodi and semNodi[s.a] and semNodi[s.a][s.b]
    if sg and s.rispetta then
      for _, x in ipairs(sg) do
        if (x.action == 2 or x.action == 1) and x.pos then
          local ds = (x.pos.x - s.pos.x) * ex + (x.pos.y - s.pos.y) * ey
          if ds > 0 and ds < 22 and not (x.action == 1 and ds < 7) then vv = min(vv, max(0, ds - 1.6) * 0.75) end
        end
      end
    end
    s.sposta = s.sposta + clamp(meta - s.sposta, -2.4 * dt, 2.4 * dt)
    local off = clamp(base + s.sposta, -raggio + 0.45, raggio - 0.35)
    -- punto da inseguire, qualche metro avanti lungo il percorso
    local avanti = clamp(s.v * 0.7, 3.2, 9)
    local ta, fx, fy = t + avanti, ex, ey
    if ta <= L or not s.c then
      bersaglio:set(n1.pos.x + ex * ta, n1.pos.y + ey * ta, 0)
    else
      local n3 = mappa.nodes[s.c]
      local hx, hy = n3.pos.x - n2.pos.x, n3.pos.y - n2.pos.y
      local hl = sqrt(hx * hx + hy * hy) + 1e-6
      fx, fy = hx / hl, hy / hl
      bersaglio:set(n2.pos.x + fx * min(ta - L, hl), n2.pos.y + fy * min(ta - L, hl), 0)
    end
    local tx, ty = bersaglio.x + fy * off - s.pos.x, bersaglio.y - fx * off - s.pos.y
    local tl = sqrt(tx * tx + ty * ty) + 1e-6
    tx, ty = tx / tl, ty / tl
    local seno, coseno = dx * ty - dy * tx, dx * tx + dy * ty
    local ang = math.atan2(seno, coseno)
    vv = vv * clamp(1.05 - abs(ang) * 0.75, 0.3, 1)
    if s.veicolo then -- scooter vero: gli si dice solo dove andare e quanto forte, al resto pensa la fisica
      s.quota = s.pos.z
      s.ordine = (s.ordine or 0) - dt
      s.bloccato = (s.v < 0.4 and vv > 1.5) and (s.bloccato or 0) + dt or 0
      if s.bloccato > 8 and lontano > 40 then lasciaVero(s, true) return end
      if s.ordine <= 0 and not s.lancio then
        s.ordine = 0.1
        local veh = getObjectByID(s.veicolo)
        if veh then ordina(veh, 'vai', s.pos.x + tx * tl, s.pos.y + ty * tl, s.pos.z, vv) end
      end
      return
    end
    s.vl = s.v
    s.v = s.v + clamp(vv - s.v, -7 * dt, 2.8 * dt)
    local passo = clamp(ang, -2.6 * dt, 2.6 * dt)
    if s.v < 0.4 then passo = 0 end
    local c, k = math.cos(passo), math.sin(passo)
    s.dir:set(dx * c - dy * k, dx * k + dy * c, 0)
    s.dir:normalize()
    s.pos.x = s.pos.x + s.dir.x * s.v * dt
    s.pos.y = s.pos.y + s.dir.y * s.v * dt
    local piega = dt > 0 and clamp(-passo / dt * s.v * 0.11, -0.55, 0.55) or 0
    s.piega = s.piega + (piega - s.piega) * min(1, 6 * dt)
    s.verso = 1
    s.quota = n1.pos.z + (n2.pos.z - n1.pos.z) * clamp(t / L, 0, 1)
  end

  -- quota del suolo: precisa solo vicino, dove si vede
  local z = s.quota or s.pos.z
  if lontano < 110 then
    tasta:set(s.pos.x, s.pos.y, z + 1.3)
    local h = be:getSurfaceHeightBelow(tasta)
    if h and h > z - 3 and h < z + 1.3 then z = h end
  end
  s.pos.z = s.pos.z + (z - s.pos.z) * min(1, 14 * dt + (dt == 0 and 0 or 0.02))
  if abs(s.pos.z - z) > 1.5 then s.pos.z = z end
  local destraX, destraY = s.dir.y, -s.dir.x
  local ps, pc = math.sin(s.piega) * (s.verso or 1), math.cos(s.piega)
  inclina:set(destraX * ps, destraY * ps, pc)
  local q = quatFromDir(vec3(-s.dir.x, -s.dir.y, 0), inclina) -- il modello guarda verso -y
  vela(s, o, lontano > 300)
  o:setPosRot(s.pos.x, s.pos.y, s.pos.z + (s.stato == 'caduto' and 0.16 * min(1, s.piega) or 0), q.x, q.y, q.z, q.w)
end

-- scooter in sosta: se un veicolo li tocca cadono e strisciano
local caduti = {} -- [indice moto] = {s, item}
local scorta = {} -- [forma] = {id, ...} oggetti liberi
local grigliaMoto = {}
local motoVera = {} -- [indice moto] = id del veicolo che ne ha preso il posto

local function preparaMoto()
  table.clear(grigliaMoto)
  table.clear(caduti)
  table.clear(scorta)
  for i, a in ipairs(dati.moto or {}) do
    local k = cella(a[2], a[3])
    local g = grigliaMoto[k]
    if not g then g = {}; grigliaMoto[k] = g end
    g[#g + 1] = i
  end
end

local function prendiForma(t)
  scorta[t] = scorta[t] or {}
  local id = table.remove(scorta[t])
  if id then return id end
  local o = createObject('TSStatic')
  o:setField('shapeName', 0, dati.motoForme[t + 1])
  o:setField('collisionType', 0, 'None')
  o:setField('decalType', 0, 'None')
  o.canSave = false
  o.hidden = true
  o:registerObject(Sim.getUniqueName('scooter_caduto'))
  if not simObjectExists(o) then return nil end
  if gruppo then gruppo:addObject(o) end
  return o:getId()
end

local function urtaMoto(v) -- v: veicolo in movimento
  if not v.vel or not v.dirVec then return end
  local vx, vy = v.vel.x, v.vel.y
  if vx * vx + vy * vy < 1 then return end
  local ci, cj = floor(v.pos.x / LATO), floor(v.pos.y / LATO)
  local qx, qy = v.dirVec.x, v.dirVec.y
  for i = ci - 1, ci + 1 do
    for j = cj - 1, cj + 1 do
      local g = grigliaMoto[i * 4096 + j]
      if g then
        for _, k in ipairs(g) do
          if not caduti[k] and not motoVera[k] then
            local a = dati.moto[k]
            local rx, ry = a[2] - v.pos.x, a[3] - v.pos.y
            if rx * rx + ry * ry < 9 and abs(rx * qx + ry * qy) < 2.5 and abs(rx * qy - ry * qx) < 1.25 then
              local id = prendiForma(a[1])
              local item = id and togliItem(a[2], a[3], a[4], 'ps_', 0.5)
              if item then
                local dir = vec3(a[5], a[6], 0)
                caduti[k] = {item = item, forma = a[1], s = {id = id, stato = 'caduto', t = 0, pos = vec3(a[2], a[3], a[4]), dir = dir, vel = vec3(vx * 0.75, vy * 0.75, 0), piega = 0.1, verso = (vx * dir.y - vy * dir.x) > 0 and 1 or -1, gira = (random() - 0.5) * 5, quota = a[4]}}
              elseif id then
                table.insert(scorta[a[1]], id)
              end
            end
          end
        end
      end
    end
  end
end

-- davanti alle ruote del giocatore gli scooter in sosta diventano veri: in piedi sul cavalletto, cadono da soli se li si urta
local soste = {} -- [id] = {variante, pronta, eta, moto = indice o nil, item}
local orologioSoste = 0
local function lasciaSosta(id, r, spostata)
  local veh = getObjectByID(id)
  if veh then veh:resetBrokenFlexMesh(); veh:setActive(0) end
  if r.moto then
    motoVera[r.moto] = nil
    rimettiItem(r.item)
  end
  r.moto, r.item, r.mossa = nil, nil, false
end

local function scambiaSoste(dt)
  for id, r in pairs(soste) do
    r.eta = r.eta + dt
    local veh = getObjectByID(id)
    if not veh then
      if r.moto then motoVera[r.moto] = nil; rimettiItem(r.item) end
      soste[id] = nil
    elseif not r.pronta then
      if r.eta > 0.8 then r.pronta = true; veh:setActive(0) end
    elseif r.moto then
      local a = dati.moto[r.moto]
      local x, y = be:getObjectPositionXYZ(id)
      local d = dati.motoVere[r.variante]
      local dx, dy = x - a[5] * d.mezzo - a[2], y - a[6] * d.mezzo - a[3]
      local _, _, uz = veh:getDirectionVectorUpXYZ()
      if r.eta > 0.5 and (dx * dx + dy * dy > 0.15 or uz < 0.85) and not r.mossa then r.mossa = true; conta.cadute = conta.cadute + 1 end
      local gx, gy = x - fuoco.pos.x, y - fuoco.pos.y
      if gx * gx + gy * gy > (r.mossa and 14400 or 2500) then lasciaSosta(id, r) end
    end
  end
  -- le piu' vicine alla strada che si sta per fare
  local vx, vy = fuoco.vel.x, fuoco.vel.y
  local v = sqrt(vx * vx + vy * vy)
  local ax, ay = fuoco.pos.x + vx * 0.7, fuoco.pos.y + vy * 0.7
  local ci, cj = floor(ax / LATO), floor(ay / LATO)
  local raggio = 13 + min(v, 25) * 0.55
  local fatti = 0
  for i = ci - 1, ci + 1 do
    for j = cj - 1, cj + 1 do
      for _, k in ipairs(grigliaMoto[i * 4096 + j] or {}) do
        if fatti < 2 and not motoVera[k] and not caduti[k] then
          local a = dati.moto[k]
          local dx, dy = a[2] - ax, a[3] - ay
          if dx * dx + dy * dy < raggio * raggio and not ingombro(a[2], a[3]) then
            for id, r in pairs(soste) do
              if r.pronta and not r.moto and r.variante == a[1] + 1 then
                local item = togliItem(a[2], a[3], a[4], 'ps_', 0.5)
                local veh = getObjectByID(id)
                if item and veh then
                  local d = dati.motoVere[r.variante]
                  davanti:set(a[5], a[6], 0)
                  veh:setActive(1)
                  local ok, fatto = pcall(posaVerso, veh, a[2] - a[5] * d.cy, a[3] - a[6] * d.cy, a[4], davanti, alto)
                  if ok and fatto then
                    r.moto, r.item, r.eta, r.mossa = k, item, 0, false
                    motoVera[k] = id
                    fatti = fatti + 1
                  else
                    avviso('posasosta', 'scooter in sosta non posato: ' .. tostring(fatto))
                    veh:setActive(0)
                    rimettiItem(item)
                  end
                end
                break
              end
            end
          end
        end
      end
    end
  end
end

-- veicoli degli scooter: si creano dopo le auto, uno per volta
local motoDaCreare = {}
local function preparaVeri()
  motoDaCreare = {}
  if dati.motoVere and scelte.veri > 0 then -- in sosta: tanti per modello quanto quel modello e' diffuso in strada
    local m, tot = memoria() or 16, 0
    local quante = m < 2 and 7 or m < 4 and 14 or 24
    for _, d in ipairs(dati.motoVere) do tot = tot + d.quante end
    local avanzo = 0
    for i, d in ipairs(dati.motoVere) do
      avanzo = avanzo + quante * d.quante / tot
      while avanzo >= 0.5 do avanzo = avanzo - 1; motoDaCreare[#motoDaCreare + 1] = {config = d.config, variante = i, sosta = true} end
    end
  end
  if dati.scooterVeri then for i = 1, min(scelte.veri, scelte.scooter) do motoDaCreare[#motoDaCreare + 1] = {config = dati.scooterVeri[(i - 1) % #dati.scooterVeri + 1].config, variante = (i - 1) % #dati.scooterVeri + 1} end end
end
local function creaVero()
  local c = motoDaCreare[#motoDaCreare]
  if not c or poca(1.0, 'gli scooter veri') then return end
  table.remove(motoDaCreare)
  numero = numero + 1
  local veh = nuovoVeicolo('scooter_napoli', c.config, 'scooter_vivo_' .. numero)
  if veh then (c.sosta and soste or veri)[veh:getId()] = {variante = c.variante, eta = 0, pronta = false} end
end

local function muoviCaduti(dt)
  for k, c in pairs(caduti) do
    if c.s.t < 6 then
      muovi(c.s, dt)
    else
      c.s.t = c.s.t + dt
      local dx, dy = c.s.pos.x - fuoco.pos.x, c.s.pos.y - fuoco.pos.y
      if dx * dx + dy * dy > 62500 then -- lontano: torna in piedi al suo posto
        local o = scenetree.findObjectById(c.s.id)
        if o then o.hidden = true end
        scorta[c.forma] = scorta[c.forma] or {}
        table.insert(scorta[c.forma], c.s.id)
        rimettiItem(c.item)
        caduti[k] = nil
      end
    end
  end
end

local function togliScooter()
  for k, c in pairs(caduti) do rimettiItem(c.item) end
  table.clear(caduti)
  table.clear(scorta)
  if gruppo then pcall(function() gruppo:deleteAllObjects(); gruppo:delete() end) end
  gruppo = nil
  table.clear(scooter)
end

---------------------------------------------------------------- semafori ----
local lampade = {}
local function accendi(nome, stati)
  local l = lampade[nome]
  if not l then
    l = {}
    for k = 0, 2 do
      local o = scenetree.findObject(nome .. '_l' .. k)
      l[k + 1] = o and o:getId() or false
    end
    lampade[nome] = l
  end
  for k = 1, 3 do
    local o = l[k] and scenetree.findObjectById(l[k])
    if o then o.hidden = not (stati and stati[k]) end
  end
end

local function onTrafficSignalUpdate(novita)
  if fase == 'spenta' then return end
  for nome, d in pairs(novita or {}) do
    if type(nome) == 'string' and nome:sub(1, 9) == 'semaforo_' then accendi(nome, d.lightStates) end
  end
end

---------------------------------------------------------------- traffico ----
local MARCIA = {'vivace_base', 'covet_base', 'vivace_standard', 'covet_high', 'etki_eu_facelift', 'sunburst2_eu_sedan_base', 'vivace_base', 'pessima_standard', 'covet_base', 'etk800_eu_base_wagon', 'vivace_sport', 'sunburst2_eu_wagon_base', 'van_vanster', 'covet_base', 'lansdale_eu_facelift_base', 'etki_eu_pre', 'vivace_ev', 'covet_drivingschool', 'pessima_sport', 'van_delivery'}
local camion = {}
local orologioCamion = 0

local function configCamion() -- un camion medio cassonato, se il gioco ce l'ha
  local ok, m = pcall(core_vehicles.getModel, 'md_series')
  if not ok or type(m) ~= 'table' or type(m.configs) ~= 'table' then return nil end
  local buoni, altri = {}, {}
  for k in pairs(m.configs) do
    local n = tostring(k):lower()
    if n:find('box') or n:find('cargo') or n:find('delivery') then buoni[#buoni + 1] = k
    elseif not (n:find('race') or n:find('tow') or n:find('crane') or n:find('tanker') or n:find('frame')) then altri[#altri + 1] = k end
  end
  local l = #buoni > 0 and buoni or altri
  return l[1] and l[random(#l)]
end

local function avviaTraffico()
  if scelte.traffico < 1 then return end
  local g, k = {}, random(#MARCIA)
  local c = scelte.camion > 0 and configCamion()
  for i = 1, scelte.traffico do
    if c and i <= scelte.camion then
      g[i] = {model = 'md_series', config = c}
    else
      g[i] = {model = 'simple_traffic', config = MARCIA[(k + i) % #MARCIA + 1]}
    end
  end
  local ok, err = pcall(gameplay_traffic.setupTrafficHelper, #g, {vehGroup = g, activeAmount = #g}, 0)
  if not ok then avviso('traffico', 'traffico non avviato: ' .. tostring(err)) end
end

local function curaCamion() -- un camion finito in un vicolo, lontano dal giocatore, viene spostato altrove
  if not gameplay_traffic or not gameplay_traffic.getTrafficData then return end
  for id in pairs(gameplay_traffic.getTrafficData() or {}) do
    local veh = getObjectByID(id)
    if veh and veh:getActive() and veh.jbeam == 'md_series' then
      local p = veh:getPosition()
      local dx, dy = p.x - fuoco.pos.x, p.y - fuoco.pos.y
      if dx * dx + dy * dy > 8100 then
        local a, b = map.findClosestRoad(p)
        local n = a and mappa and mappa.nodes[a]
        if n and (n.radius or 3) < 2.1 then pcall(gameplay_traffic.forceTeleport, id, nil, nil, 120, 600) end
      end
    end
  end
end

---------------------------------------------------------------- autobus ANM ----
-- Ogni autobus fa la sua linea vera: percorso e fermate da OpenStreetMap, guida dell'IA del gioco (ai.driveUsingPath). Lontano dal giocatore ricompare piu' avanti sulla linea.
local autobus = {} -- [id] = {linea, pronto, eta, i, fermata, sosta, fermo}
local orologioBus = 0
local PASSO_BUS = 15 -- metri fra i punti del percorso
local V_BUS = 10.5

local function lineaVicina(usate) -- una linea che passa dalle parti del giocatore, meglio se non c'e' gia'
  local buone, altre = {}, {}
  for n, l in ipairs(dati.linee or {}) do
    if #l.punti > 24 then
      for i = 1, #l.punti, 4 do
        local dx, dy = l.punti[i][1] - fuoco.pos.x, l.punti[i][2] - fuoco.pos.y
        if dx * dx + dy * dy < 160000 then
          if usate[n] then altre[#altre + 1] = n else buone[#buone + 1] = n end
          break
        end
      end
    end
  end
  local g = #buone > 0 and buone or altre
  return g[1] and g[random(#g)]
end

local function versoBus(l, i)
  local p, q = l.punti[i], l.punti[min(i + 1, #l.punti)]
  if p == q then p = l.punti[i - 1] end
  local dx, dy, dz = q[1] - p[1], q[2] - p[2], q[3] - p[3]
  local n = sqrt(dx * dx + dy * dy) + 1e-6
  return dx / n, dy / n, dz / n
end

local function partiBus(veh, b) -- itinerario per l'IA: i nodi stradali che seguono, nel verso di marcia
  local l, lista, prima = dati.linee[b.linea], {}, nil
  for i = min(b.i + 1, #l.punti), min(b.i + 70, #l.punti), 2 do
    local p = l.punti[i]
    local n1, n2 = map.findClosestRoad(vec3(p[1], p[2], p[3]))
    local a, c = n1 and mappa.nodes[n1], n2 and mappa.nodes[n2]
    if a and c then
      local dx, dy = versoBus(l, i)
      local n = ((c.pos.x - a.pos.x) * dx + (c.pos.y - a.pos.y) * dy) > 0 and n2 or n1
      if n ~= prima and n ~= lista[#lista - 1] then lista[#lista + 1] = n; prima = n end
    end
  end
  if #lista < 2 then return false end
  b.fine = min(b.i + 70, #l.punti)
  local t = {}
  for k, n in ipairs(lista) do t[k] = '"' .. n .. '"' end
  veh:queueLuaCommand('ai.driveUsingPath({wpTargetList = {' .. table.concat(t, ',') .. "}, driveInLane = 'on', avoidCars = 'on', routeSpeed = " .. V_BUS .. ", routeSpeedMode = 'limit', aggression = 0.32})")
  return true
end

local function mettiBus(id, b) -- sceglie un punto della linea fuori dalla vista immediata e ci mette l'autobus
  local l, veh = dati.linee[b.linea], getObjectByID(id)
  local scelto, voto = nil, -1e9
  for i = 2, #l.punti - 12 do
    local p = l.punti[i]
    local dx, dy = p[1] - fuoco.pos.x, p[2] - fuoco.pos.y
    local d = sqrt(dx * dx + dy * dy)
    if d > 105 and d < 330 then
      local ux, uy = versoBus(l, i)
      local viene = -(dx * ux + dy * uy) / d -- 1: viene verso il giocatore
      local w = viene * 60 - abs(d - 160) * 0.3 + random() * 50
      for _, v in ipairs(veicoli) do if abs(v.pos.x - p[1]) < 13 and abs(v.pos.y - p[2]) < 13 then w = w - 500 end end
      if w > voto and w > -300 then scelto, voto = i, w end
    end
  end
  if not scelto then return false end
  local p = l.punti[scelto]
  local ux, uy, uz = versoBus(l, scelto)
  local di = 0
  local n1, n2 = map.findClosestRoad(vec3(p[1], p[2], p[3]))
  local link = n1 and n2 and legame(n1, n2)
  if link then
    local r = ((mappa.nodes[n1].radius or 3) + (mappa.nodes[n2].radius or 3)) / 2
    di = clamp(link.oneWay and 0 or r * 0.48, 0, max(0, r - 1.4))
  end
  local tasto = vec3(p[1] + uy * di, p[2] - ux * di, p[3] + 2)
  local h = be:getSurfaceHeightBelow(tasto)
  local z = h and abs(h - p[3]) < 3 and h or p[3]
  veh:setActive(1)
  local ok, fatto = pcall(posaVerso, veh, tasto.x - ux * dati.busCentro, tasto.y - uy * dati.busCentro, z + 0.05, vec3(ux, uy, uz), alto)
  if not ok or not fatto then avviso('posabus', 'autobus non messo in strada: ' .. tostring(fatto)); veh:setActive(0) return false end
  b.i, b.eta, b.sosta, b.fermo, b.partito, b.fermata = scelto, 0, nil, 0, false, nil
  b.inStrada = true
  return true
end

local function curaBus(dt)
  local quanti, usate = 0, {}
  for id, b in pairs(autobus) do
    quanti = quanti + 1
    usate[b.linea] = true
    b.eta = b.eta + dt
    local veh = getObjectByID(id)
    if not veh then autobus[id] = nil
    elseif not b.pronto then
      if b.eta > 1.2 then b.pronto = true; veh:setActive(0) end
    elseif not b.inStrada then
      b.attesa = (b.attesa or 0) + dt
      if mettiBus(id, b) then b.attesa = 0
      elseif b.attesa > 25 then veh:delete(); autobus[id] = nil end -- la linea non passa piu' di qui: ne arrivera' uno di un'altra
    else
      local l = dati.linee[b.linea]
      local x, y = be:getObjectPositionXYZ(id)
      local vx, vy = be:getObjectVelocityXYZ(id)
      local v = sqrt(vx * vx + vy * vy)
      local gx, gy = x - fuoco.pos.x, y - fuoco.pos.y
      local d = sqrt(gx * gx + gy * gy)
      if not b.partito then
        if b.eta > 0.5 then b.partito = partiBus(veh, b) end
        if not b.partito and b.eta > 1 then b.inStrada = false; veh:setActive(0) end
      else
        -- a che punto della linea siamo
        for k = b.i, min(b.i + 6, #l.punti) do
          local p, q = l.punti[k], l.punti[b.i]
          if (p[1] - x) ^ 2 + (p[2] - y) ^ 2 < (q[1] - x) ^ 2 + (q[2] - y) ^ 2 then b.i = k end
        end
        local s = (b.i - 1) * PASSO_BUS
        if b.sosta then -- alla fermata: porte aperte qualche secondo
          b.sosta = b.sosta - dt
          if b.sosta <= 0 then b.sosta = nil; b.fermo = 0; veh:queueLuaCommand('ai.setSpeed(' .. V_BUS .. ')') end
        elseif b.frena then
          if v < 0.4 or b.frena > 9 then b.frena = nil; b.sosta = 6 + random() * 5; conta.fermate = conta.fermate + 1 else b.frena = b.frena + dt end
        else
          for _, f in ipairs(l.fermate) do
            local manca = f - s
            if f ~= b.fermata and manca > -8 and manca < 5 + v * v / 3 then
              b.fermata = f
              b.frena = 0
              veh:queueLuaCommand('ai.setSpeed(0)')
              break
            end
          end
          b.fermo = v < 0.5 and b.fermo + dt or 0
        end
        if b.i > (b.fine or 0) - 6 and b.i < #l.punti - 12 then partiBus(veh, b) end
        local _, _, uz = veh:getDirectionVectorUpXYZ()
        if d > 420 or (b.i >= #l.punti - 3 and d > 90) or (b.fermo > 30 and d > 90) or (uz < 0.6 and d > 150) then
          veh:queueLuaCommand("ai.setMode('disabled')")
          veh:setActive(0)
          b.inStrada = false
        end
      end
    end
  end
  if quanti < scelte.bus and dati.linee and #dati.linee > 0 and #daCreare == 0 and not poca(1.2, "l'autobus") then
    local n = lineaVicina(usate)
    if n then
      numero = numero + 1
      local veh = nuovoVeicolo('simple_traffic', dati.linee[n].config, 'bus_anm_' .. numero)
      if veh then autobus[veh:getId()] = {linea = n, eta = 0, pronto = false} else scelte.bus = 0 end
    end
  end
end

---------------------------------------------------------------- finestra delle scelte ----
local finestra = nil
local function disegnaFinestra()
  local im = ui_imgui
  if not im then return end
  if not finestra then
    finestra = {aperta = im.BoolPtr(true), auto = im.IntPtr(scelte.auto), leggere = im.IntPtr(scelte.leggere), traffico = im.IntPtr(scelte.traffico), camion = im.IntPtr(scelte.camion), bus = im.IntPtr(scelte.bus), scooter = im.IntPtr(scelte.scooter), veri = im.IntPtr(scelte.veri), t = 0}
  end
  if not finestra.aperta[0] then return end
  im.SetNextWindowSize(im.ImVec2(430, 300), im.Cond_FirstUseEver)
  if im.Begin('Portici viva', finestra.aperta) then
    im.SliderInt('auto in sosta del gioco', finestra.auto, 0, 40)
    im.SliderInt('auto in sosta leggere', finestra.leggere, 0, 60)
    im.SliderInt('traffico', finestra.traffico, 0, 60)
    im.SliderInt('di cui camion', finestra.camion, 0, 4)
    im.SliderInt('autobus ANM', finestra.bus, 0, 5)
    im.SliderInt('scooter', finestra.scooter, 0, 60)
    im.SliderInt('di cui con fisica vera', finestra.veri, 0, 16)
    if im.Button('Applica') then
      M.imposta({auto = finestra.auto[0], leggere = finestra.leggere[0], traffico = finestra.traffico[0], camion = finestra.camion[0], bus = finestra.bus[0], scooter = finestra.scooter[0], veri = finestra.veri[0]})
    end
    im.SameLine()
    im.TextUnformatted('se scatta, abbassa traffico e auto')
    im.TextUnformatted(finestra.riga or '')
  end
  im.End()
end

---------------------------------------------------------------- vita del plugin ----
local function annota() -- una riga di diario
  local dt = orologioDiario
  if dt < 5 then return end
  local vere, tot, traffico, giu, sv, mv, nb = 0, 0, 0, 0, 0, 0, 0
  for _, r in pairs(riserva) do tot = tot + 1; if r.auto then vere = vere + 1 end end
  for _, r in pairs(veri) do if r.di then sv = sv + 1 end end
  for _, r in pairs(soste) do if r.moto then mv = mv + 1 end end
  for _, b in pairs(autobus) do if b.inStrada then nb = nb + 1 end end
  if gameplay_traffic and gameplay_traffic.getTrafficData then for _ in pairs(gameplay_traffic.getTrafficData() or {}) do traffico = traffico + 1 end end
  for _ in pairs(caduti) do giu = giu + 1 end
  local libera, usata = memoria()
  local v = sqrt(fuoco.vel.x * fuoco.vel.x + fuoco.vel.y * fuoco.vel.y) * 3.6
  scrivi(string.format('pos %d,%d,%d a %d km/h, %d fps | auto vere %d di %d, ancora finte vicino %d, scambi %d, copie tolte %d rimesse %d mancate %d | traffico %d, bus %d (fermate %d), scooter %d di cui veri %d, in sosta veri %d, caduti %d | Lua %d MB, gioco %.1f GB, liberi %.1f GB',
    fuoco.pos.x, fuoco.pos.y, fuoco.pos.z, v, fotogrammi / dt, vere, tot, scoperte, conta.scambi, conta.tolte, conta.rimesse, conta.mancate, traffico, nb, conta.fermate, #scooter, sv, mv, giu + conta.cadute, collectgarbage('count') / 1024, usata or -1, libera or -1))
  if finestra then finestra.riga = string.format('%d fps, %d auto solide di %d, %d scooter veri, %d bus, %.1f GB liberi%s', fotogrammi / dt, vere, tot, sv, nb, libera or -1, vere == 0 and #daCreare > 0 and ' - le auto stanno arrivando' or '') end
  orologioDiario, fotogrammi = 0, 0
end

local function spegni()
  for id in pairs(riserva) do
    local veh = getObjectByID(id)
    if veh then pcall(function() veh:delete() end) end
  end
  table.clear(riserva)
  table.clear(perModello)
  for i, n in pairs(nascosta) do rimettiItem(n) end -- anche le copie delle auto spostate
  table.clear(nascosta)
  table.clear(daRimettere)
  table.clear(senzaCopia)
  table.clear(daCreare)
  for _, r in pairs(soste) do if r.moto then rimettiItem(r.item) end end
  for _, gruppoV in ipairs({veri, soste, autobus}) do
    for id in pairs(gruppoV) do
      local veh = getObjectByID(id)
      if veh then pcall(function() veh:delete() end) end
    end
    table.clear(gruppoV)
  end
  table.clear(motoVera)
  table.clear(motoDaCreare)
  togliScooter()
end

local function aggiornaFuoco()
  local veh = getPlayerVehicle(0)
  if veh then
    fuoco.id = veh:getId()
    fuoco.pos:set(be:getObjectPositionXYZ(fuoco.id))
    fuoco.vel:set(be:getObjectVelocityXYZ(fuoco.id))
    if commands and commands.isFreeCamera() then
      fuoco.pos:set(core_camera.getPositionXYZ())
      fuoco.vel:set(0, 0, 0)
    end
    return true
  end
  fuoco.id = -1
  fuoco.pos:set(core_camera.getPositionXYZ())
  fuoco.vel:set(0, 0, 0)
  return false
end

local function accendiTutto()
  dati = jsonReadFile('/levels/' .. LIVELLO .. '/vita.json')
  if not dati or not dati.auto then
    log('E', logTag, 'vita.json non trovato: niente auto in sosta')
    fase = 'spenta'
    return
  end
  dati.occupata = {}
  preparaGriglia()
  local n = preparaArchi()
  preparaMoto()
  creaRiserva()
  creaScooter()
  preparaVeri()
  for _, s in ipairs(core_trafficSignals.getSignals() or {}) do
    if s.name and s.name:sub(1, 9) == 'semaforo_' then
      local ok, _, st = pcall(function() return s:getState() end)
      if ok and st and st.lights then accendi(s.name, {st.lights[1] ~= 'black', st.lights[2] ~= 'black', st.lights[3] ~= 'black'}) end
    end
  end
  avviaTraffico()
  fase = 'accesa'
  scrivi(string.format('accesa: scelte %d auto del gioco, %d leggere, %d traffico, %d camion, %d bus, %d scooter, %d veri; %d nuclei, %.1f GB liberi', scelte.auto, scelte.leggere, scelte.traffico, scelte.camion, scelte.bus, scelte.scooter, scelte.veri, nuclei(), memoria() or -1))
  log('I', logTag, string.format('accesa: %d auto in sosta, %d vere in riserva, %d traffico, %d scooter, %d archi', #dati.auto, #daCreare, scelte.traffico, #scooter, n))
end

local function onUpdate(dtReal, dtSim)
  if fase == 'spenta' then return end
  if fase == 'attesa' then
    attesa = attesa - dtReal
    if attesa <= 0 and aggiornaFuoco() and map and map.getMap() and next(map.getMap().nodes or {}) then
      local ok, err = pcall(accendiTutto)
      if not ok then log('E', logTag, 'avvio non riuscito: ' .. tostring(err)); fase = 'spenta' end
    end
    return
  end
  aggiornaFuoco()
  orologioDiario, fotogrammi = orologioDiario + dtReal, fotogrammi + 1
  pcall(annota)

  orologioCrea = orologioCrea + dtReal
  aspettaMemoria = max(0, aspettaMemoria - dtReal)
  if orologioCrea > 0.3 and aspettaMemoria <= 0 then
    orologioCrea = 0
    if #daCreare > 0 then creaUno() elseif #motoDaCreare > 0 then
      local okv, errv = pcall(creaVero)
      if not okv then avviso('creavero', 'scooter vero: ' .. tostring(errv)); table.clear(motoDaCreare) end
    end
  end

  orologioScambio = orologioScambio + dtReal
  if orologioScambio > 0.12 then
    local ok, err = pcall(scambia, orologioScambio)
    if not ok then avviso('scambio', 'scambio auto: ' .. tostring(err)) end
    orologioScambio = 0
  end

  if dtSim > 0 then
    leggiVeicoli()
    semNodi = core_trafficSignals.getMapNodeSignals()
    local dt = min(dtSim, 0.06)
    local okm, errm = pcall(function()
      for _, v in ipairs(veicoli) do urtaMoto(v) end
      muoviCaduti(dt)
    end)
    if not okm then avviso('moto', 'scooter in sosta: ' .. tostring(errm)) end
    for _, s in ipairs(scooter) do
      local ok, err = pcall(muovi, s, dt)
      if not ok then avviso('scooter', 'scooter: ' .. tostring(err)); if s.veicolo then pcall(lasciaVero, s, true) end s.stato = 'fermo'; s.t = 0 end
    end
  end

  orologioVeri, orologioSoste, orologioBus = orologioVeri + dtReal, orologioSoste + dtReal, orologioBus + dtReal
  if orologioVeri > 0.15 then local ok, err = pcall(scambiaScooter, orologioVeri); orologioVeri = 0; if not ok then avviso('veri', 'scooter veri: ' .. tostring(err)) end end
  if orologioSoste > 0.12 then local ok, err = pcall(scambiaSoste, orologioSoste); orologioSoste = 0; if not ok then avviso('soste', 'scooter in sosta veri: ' .. tostring(err)) end end
  if orologioBus > 0.25 then local ok, err = pcall(curaBus, orologioBus); orologioBus = 0; if not ok then avviso('bus', 'autobus: ' .. tostring(err)) end end

  orologioCamion = orologioCamion + dtReal
  if orologioCamion > 3 then orologioCamion = 0; pcall(curaCamion) end

  local ok, err = pcall(disegnaFinestra)
  if not ok then avviso('finestra', 'finestra: ' .. tostring(err)) end
end

local function inizia()
  if getCurrentLevelIdentifier() ~= LIVELLO then return end
  if fase ~= 'spenta' then return end
  scelte = leggiScelte()
  table.clear(avvisi)
  table.clear(lampade)
  finestra = nil
  conta.tolte, conta.rimesse, conta.mancate, conta.scambi, conta.cadute, conta.fermate = 0, 0, 0, 0, 0, 0
  aspettaMemoria = 0
  orologioDiario, fotogrammi = 0, 0
  accorciaDiario()
  scrivi('---- mappa caricata')
  fase = 'attesa'
  attesa = 4
end

local function onClientEndMission()
  if fase == 'spenta' then return end
  fase = 'spenta'
  scrivi('mappa chiusa regolarmente')
  -- veicoli e oggetti li toglie il gioco insieme al livello
  table.clear(riserva); table.clear(perModello); table.clear(nascosta); table.clear(daRimettere); table.clear(senzaCopia); table.clear(daCreare); table.clear(veicoli); table.clear(scooter); table.clear(archi); table.clear(caduti); table.clear(scorta); table.clear(grigliaMoto); table.clear(veri); table.clear(soste); table.clear(autobus); table.clear(motoVera); table.clear(motoDaCreare)
  gruppo, dati, mappa, semNodi = nil, nil, nil, nil
end

local function onVehicleDestroyed(id) if fase ~= 'spenta' then toltaDalGioco(id) end end

local function imposta(s) -- cambia i numeri senza ricaricare la mappa
  if fase ~= 'accesa' then return end
  for k, v in pairs(s) do scelte[k] = v end
  jsonWriteFile(FILE_SCELTE, scelte, true)
  scrivi(string.format('scelte cambiate: %d auto del gioco, %d leggere, %d traffico, %d camion, %d bus, %d scooter, %d veri', scelte.auto, scelte.leggere, scelte.traffico, scelte.camion, scelte.bus, scelte.scooter, scelte.veri))
  for id in pairs(riserva) do libera(id, false) end
  spegni()
  dati.occupata = {}
  preparaMoto()
  creaRiserva()
  creaScooter()
  preparaVeri()
  if gameplay_traffic then
    pcall(gameplay_traffic.deleteVehicles)
    avviaTraffico()
  end
end

M.onUpdate = onUpdate
M.onClientPostStartMission = inizia
M.onWorldReadyState = function(stato) if stato == 2 then inizia() end end
M.onExtensionLoaded = function() if getCurrentLevelIdentifier() then inizia() end end
M.onExtensionUnloaded = function() if fase == 'accesa' then for id in pairs(riserva) do libera(id, false) end spegni() end fase = 'spenta' end
M.onClientEndMission = onClientEndMission
M.onVehicleDestroyed = onVehicleDestroyed
M.onExit = function() if fase ~= 'spenta' then scrivi('gioco chiuso regolarmente') end end
M.onNavgraphReloaded = function() if fase == 'accesa' then preparaArchi(); for _, s in ipairs(scooter) do if s.veicolo then lasciaVero(s, true) end s.stato = 'fermo'; s.t = 0 end end end
M.onTrafficSignalUpdate = onTrafficSignalUpdate
M.imposta = imposta
M.stato = function() local n = 0 for _ in pairs(caduti) do n = n + 1 end return {fase = fase, scelte = scelte, riserva = riserva, scooter = #scooter, caduti = n, veri = veri, soste = soste, autobus = autobus, conta = conta, inMarcia = scooter} end

return M
