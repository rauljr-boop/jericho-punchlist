import { useState, useEffect, useRef } from "react";
import { IMPORT_DATA } from "./importData.js";

const BUILDINGS = [
  { id:2,  label:"Building 2",  type:"Type II",   units:["B2-221","B2-211","B1-222","B1-212"] },
  { id:3,  label:"Building 3",  type:"Type III",  units:["B1-321","B1-311","B2-322","B2.1 HC-312","A2-323","A2.1 HC-313"] },
  { id:4,  label:"Building 4",  type:"Type I",    units:["B1-421","B1-411","B2-422","B2-412"] },
  { id:5,  label:"Building 5",  type:"Type IA",   units:["A1-521","S1.1-HC-511","B1.1-522","C1.1 HC-512"] },
  { id:6,  label:"Building 6",  type:"Type I",    units:["B1-621","B1-611","B2-622","B2-612"] },
  { id:7,  label:"Building 7",  type:"Type I",    units:["A1-721","S1-711","B1-772","C1-712"] },
  { id:8,  label:"Building 8",  type:"Type I",    units:["A1-821","S1-811","B1-822","C1-812"] },
  { id:9,  label:"Building 9",  type:"Type I",    units:["A1-921","S1-911","B1-922","C1-912"] },
  { id:10, label:"Building 10", type:"Type I",    units:["A1-1021","S1-1011","B1-1022","C1-1012"] },
];
const ALL_UNITS = BUILDINGS.flatMap(b => b.units.map(u => ({ unit:u, building:b.label, type:b.type, bldgId:b.id })));

const CATEGORIES = [
  { id:"appliance",  label:"Appliance",       color:"#e05c8a", bg:"#fdeef4" },
  { id:"electrical", label:"Electrical",       color:"#d4a017", bg:"#fdf8ec" },
  { id:"plumbing",   label:"Plumbing",         color:"#4a90d9", bg:"#eef4fc" },
  { id:"paint",      label:"Paint",            color:"#e07b54", bg:"#fdf1ec" },
  { id:"doors",      label:"Doors / Hardware", color:"#8b6914", bg:"#f7f0e4" },
  { id:"flooring",   label:"Flooring",         color:"#6b8e5e", bg:"#eff5ec" },
  { id:"cleaning",   label:"Cleaning",         color:"#7b6da0", bg:"#f2f0f8" },
  { id:"mep",        label:"MEP",              color:"#2a8a8a", bg:"#eaf5f5" },
  { id:"drywall",    label:"Drywall",          color:"#b05a5a", bg:"#faeaea" },
  { id:"other",      label:"Other",            color:"#888",    bg:"#f3f3f3" },
];
const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

function resolveUnit(unitNum) {
  const n = String(unitNum).trim();
  return ALL_UNITS.find(u => u.unit.split("-").pop() === n)?.unit || null;
}

const STORAGE_KEY = "jericho_v4";
function loadData() { try { const r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : {}; } catch { return {}; } }
function saveData(d) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch {} }

// Parallel translate — fires all at once, returns array in order
async function translateBatch(texts) {
  const results = await Promise.all(
    texts.map(async (text) => {
      try {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 200,
            messages: [{ role: "user", content: `Translate to Mexican blue-collar construction Spanish (natural jobsite language, Mexico/Texas). Return ONLY the Spanish, nothing else.\n\n"${text}"` }]
          })
        });
        const data = await res.json();
        return data.content?.map(c => c.text || "").join("").trim() || text;
      } catch { return text; }
    })
  );
  return results;
}

const dark = "#1a2940", gold = "#c8a84b";

const Badge = ({ catId }) => {
  const cat = CAT_MAP[catId];
  return (
    <span style={{ background:cat?.bg||"#f3f3f3", color:cat?.color||"#888", borderRadius:20, padding:"2px 9px",
      fontSize:9, fontWeight:"bold", letterSpacing:.5, whiteSpace:"nowrap", border:`1px solid ${(cat?.color||"#ccc")}33` }}>
      {cat?.label || catId}
    </span>
  );
};

export default function App() {
  const [punchData, setPunchData]         = useState(loadData);
  const [selUnit, setSelUnit]             = useState(ALL_UNITS[0].unit);
  const [activeBldg, setActiveBldg]       = useState(2);
  const [inputText, setInputText]         = useState("");
  const [inputCat, setInputCat]           = useState("appliance");
  const [translating, setTranslating]     = useState(false);
  const [filterCat, setFilterCat]         = useState(null);
  const [view, setView]                   = useState("editor");
  const [showImport, setShowImport]       = useState(false);
  const [showExport, setShowExport]       = useState(false);
  const [exportCats, setExportCats]       = useState(new Set(CATEGORIES.map(c => c.id)));
  const [exportOnlyOpen, setExportOnlyOpen] = useState(false);
  const [staged, setStaged] = useState(() =>
    IMPORT_DATA.map((r, i) => ({
      id: i, unitNum: r.unitNum, resolvedUnit: resolveUnit(r.unitNum),
      en: r.en, es: r.es, cat: "appliance", selected: true,
    }))
  );
  const [importing, setImporting] = useState(false);
  const inputRef = useRef();

  useEffect(() => { saveData(punchData); }, [punchData]);

  const currentItems = punchData[selUnit] || [];
  const unitInfo     = ALL_UNITS.find(u => u.unit === selUnit);
  const bldgUnits    = BUILDINGS.find(b => b.id === activeBldg)?.units || [];
  const visibleItems = filterCat ? currentItems.filter(i => i.cat === filterCat) : currentItems;

  const totalItems = () => ALL_UNITS.reduce((a, u) => a + (punchData[u.unit]?.length || 0), 0);
  const totalDone  = () => ALL_UNITS.reduce((a, u) => a + (punchData[u.unit]?.filter(i => i.done).length || 0), 0);

  async function addManual() {
    const text = inputText.trim();
    if (!text) return;
    setTranslating(true);
    const [es] = await translateBatch([text]);
    setPunchData(prev => ({ ...prev, [selUnit]: [...(prev[selUnit] || []), { id: Date.now(), en: text, es, cat: inputCat, done: false }] }));
    setInputText("");
    setTranslating(false);
    inputRef.current?.focus();
  }

  const toggleDone = id => setPunchData(prev => ({ ...prev, [selUnit]: prev[selUnit].map(i => i.id === id ? { ...i, done: !i.done } : i) }));
  const deleteItem = id => setPunchData(prev => ({ ...prev, [selUnit]: prev[selUnit].filter(i => i.id !== id) }));
  const handleKey  = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addManual(); } };

  const setStagedCat      = (id, cat)      => setStaged(s => s.map(r => r.id === id ? { ...r, cat } : r));
  const toggleStagedSel   = id             => setStaged(s => s.map(r => r.id === id ? { ...r, selected: !r.selected } : r));
  const setStagedCatGroup = (uNum, cat)    => setStaged(s => s.map(r => r.unitNum === uNum ? { ...r, cat } : r));
  const selectAllGroup    = (uNum, v)      => setStaged(s => s.map(r => r.unitNum === uNum ? { ...r, selected: v } : r));

  // Import: translations already baked in — just commit instantly
  function commitImport() {
    setImporting(true);
    const toImport = staged.filter(r => r.selected && r.resolvedUnit);
    const newData = { ...punchData };
    toImport.forEach((r, i) => {
      newData[r.resolvedUnit] = [...(newData[r.resolvedUnit] || []),
        { id: Date.now() + i, en: r.en, es: r.es, cat: r.cat, done: false }];
    });
    setPunchData(newData);
    setImporting(false);
    setShowImport(false);
  }

  function doExport() {
    const catList   = [...exportCats];
    const catNames  = catList.map(id => CAT_MAP[id]?.label || id).join(", ");
    let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Jericho Village Punch List</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Georgia',serif;color:#1a1a1a}
.cover{background:#1a2940;color:#fff;padding:52px 46px;page-break-after:always}
.cover h1{font-size:30px;letter-spacing:3px;margin-bottom:6px}
.sub{font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:.5;margin-bottom:3px}
.meta{margin-top:16px;font-size:11px;opacity:.4}.flt{margin-top:10px;font-size:10px;color:#c8a84b}
.bldg{padding:22px 38px 4px}.bh{font-size:15px;font-weight:bold;text-transform:uppercase;letter-spacing:1.5px;color:#1a2940;border-bottom:3px solid #1a2940;padding-bottom:4px;margin-bottom:12px}
.unit{margin-bottom:14px;break-inside:avoid}.uh{background:#f0ece4;border-left:4px solid #c8a84b;padding:3px 9px;font-size:10px;font-weight:bold;letter-spacing:.8px;text-transform:uppercase;margin-bottom:4px}
.item{display:flex;align-items:flex-start;gap:7px;padding:4px 7px;border-bottom:1px solid #eee}.item.done{opacity:.4}
.cb{width:12px;height:12px;border:2px solid #1a2940;flex-shrink:0;margin-top:3px;display:flex;align-items:center;justify-content:center;font-size:8px}
.cb.chk{background:#1a2940;color:#fff}.texts{flex:1}.en{font-size:12px;line-height:1.4}.es{font-size:10px;color:#777;font-style:italic;line-height:1.4}
.bdg{font-size:9px;font-weight:bold;border-radius:10px;padding:1px 7px;flex-shrink:0;margin-top:3px;letter-spacing:.4px}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="cover"><div class="sub">Marcer Construction Company</div><h1>JERICHO VILLAGE</h1>
<div class="sub">Punch List — Issue for Construction</div>
<div class="meta">Generated: ${new Date().toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'})}</div>
<div class="meta">${totalItems()} total items · ${totalDone()} complete</div>
<div class="flt">Categories: ${catNames}${exportOnlyOpen ? " · Open items only" : ""}</div></div>`;

    for (const bldg of BUILDINGS) {
      const hasContent = bldg.units.some(u => (punchData[u] || []).some(i => catList.includes(i.cat) && (!exportOnlyOpen || !i.done)));
      if (!hasContent) continue;
      html += `<div class="bldg"><div class="bh">${bldg.label} — ${bldg.type}</div>`;
      for (const unit of bldg.units) {
        const items = (punchData[unit] || []).filter(i => catList.includes(i.cat) && (!exportOnlyOpen || !i.done));
        if (!items.length) continue;
        html += `<div class="unit"><div class="uh">${unit}</div>`;
        for (const item of items) {
          const cat = CAT_MAP[item.cat];
          html += `<div class="item${item.done ? " done" : ""}">
<div class="cb${item.done ? " chk" : ""}">${item.done ? "✓" : ""}</div>
<div class="texts"><div class="en">${item.en}</div><div class="es">${item.es}</div></div>
<div class="bdg" style="background:${cat?.bg||"#eee"};color:${cat?.color||"#888"};border:1px solid ${cat?.color||"#ccc"}33">${cat?.label||item.cat}</div>
</div>`;
        }
        html += `</div>`;
      }
      html += `</div>`;
    }
    html += `</body></html>`;
    const blob = new Blob([html], { type:"text/html" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `Jericho_PunchList_${new Date().toISOString().slice(0,10)}.html`;
    a.click(); URL.revokeObjectURL(url);
    setShowExport(false);
  }

  // ── Import Modal ──────────────────────────────────────────────────────────
  const ImportModal = () => {
    const selCount   = staged.filter(r => r.selected).length;
    const unresolved = staged.filter(r => r.selected && !r.resolvedUnit).length;
    const groups     = [...new Set(staged.map(r => r.unitNum))];
    return (
      <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.62)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200}}>
        <div style={{background:"#fff",borderRadius:12,width:900,maxWidth:"97vw",maxHeight:"93vh",display:"flex",flexDirection:"column",boxShadow:"0 24px 70px rgba(0,0,0,0.4)",overflow:"hidden",fontFamily:"Georgia,serif"}}>
          <div style={{background:dark,color:"#fff",padding:"15px 22px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0}}>
            <div>
              <div style={{fontSize:14,fontWeight:"bold",letterSpacing:1}}>Import: JV Appliance Punch List</div>
              <div style={{fontSize:10,opacity:.45,marginTop:2}}>47 items · translations pre-loaded · assign category then import instantly</div>
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center"}}>
              <button onClick={()=>setShowImport(false)} style={{background:"rgba(255,255,255,0.1)",border:"1px solid rgba(255,255,255,0.2)",color:"#fff",borderRadius:6,padding:"5px 13px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif"}}>Cancel</button>
              <button disabled={selCount===0||unresolved>0||importing} onClick={commitImport}
                style={{background:selCount===0||unresolved>0?dark:gold,border:"none",color:dark,borderRadius:6,padding:"6px 16px",fontSize:12,fontWeight:"bold",cursor:"pointer",fontFamily:"Georgia,serif",opacity:selCount===0||unresolved>0?0.5:1}}>
                {importing ? "Importing…" : `Import ${selCount} Items →`}
              </button>
            </div>
          </div>
          <div style={{padding:"8px 22px",background:"#f0ede7",borderBottom:"1px solid #e0d9d0",display:"flex",gap:5,flexWrap:"wrap",alignItems:"center",flexShrink:0}}>
            <span style={{fontSize:9,color:"#aaa",marginRight:4,textTransform:"uppercase",letterSpacing:.8}}>Categories:</span>
            {CATEGORIES.map(cat => <Badge key={cat.id} catId={cat.id} />)}
          </div>
          <div style={{overflowY:"auto",flex:1}}>
            {groups.map(unitNum => {
              const rows     = staged.filter(r => r.unitNum === unitNum);
              const resolved = rows[0]?.resolvedUnit;
              const allSel   = rows.every(r => r.selected);
              return (
                <div key={unitNum} style={{borderBottom:"1px solid #ece6de"}}>
                  <div style={{background:"#e8e3d9",padding:"7px 22px",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                    <input type="checkbox" checked={allSel} onChange={e => selectAllGroup(unitNum, e.target.checked)} style={{cursor:"pointer",accentColor:dark,width:14,height:14,flexShrink:0}}/>
                    <div style={{fontSize:12,fontWeight:"bold",color:dark,minWidth:65}}>Unit {unitNum}</div>
                    {resolved
                      ? <div style={{fontSize:10,color:"#888"}}>→ {resolved}</div>
                      : <div style={{fontSize:10,color:"#c0392b",fontWeight:"bold"}}>⚠ Unit not matched</div>}
                    <div style={{marginLeft:"auto",display:"flex",gap:4,flexWrap:"wrap",alignItems:"center"}}>
                      <span style={{fontSize:9,color:"#bbb",marginRight:2}}>Set all:</span>
                      {CATEGORIES.map(cat => (
                        <button key={cat.id} onClick={() => setStagedCatGroup(unitNum, cat.id)}
                          style={{background:cat.color,color:"#fff",border:"none",borderRadius:12,padding:"2px 9px",fontSize:9,cursor:"pointer",fontFamily:"Georgia,serif",fontWeight:"bold"}}>
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {rows.map(row => {
                    const cat = CAT_MAP[row.cat];
                    return (
                      <div key={row.id} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 22px",background:row.selected?"#fff":"#faf7f3",borderBottom:"1px solid #f3ede5"}}>
                        <input type="checkbox" checked={row.selected} onChange={() => toggleStagedSel(row.id)} style={{cursor:"pointer",accentColor:dark,width:14,height:14,flexShrink:0}}/>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{fontSize:12,color:row.selected?dark:"#bbb",lineHeight:1.4}}>{row.en}</div>
                          <div style={{fontSize:10,color:row.selected?"#999":"#ccc",fontStyle:"italic",marginTop:2}}>{row.es}</div>
                        </div>
                        <select value={row.cat} onChange={e => setStagedCat(row.id, e.target.value)} disabled={!row.selected}
                          style={{border:`2px solid ${cat?.color||"#ccc"}`,borderRadius:7,padding:"5px 9px",fontSize:11,fontFamily:"Georgia,serif",background:cat?.bg||"#fff",color:cat?.color||"#444",cursor:row.selected?"pointer":"default",outline:"none",fontWeight:"bold",minWidth:158}}>
                          {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ── Export Modal ──────────────────────────────────────────────────────────
  const ExportModal = () => (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.55)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200}} onClick={() => setShowExport(false)}>
      <div style={{background:"#fff",borderRadius:12,width:430,maxWidth:"95vw",fontFamily:"Georgia,serif",overflow:"hidden",boxShadow:"0 20px 60px rgba(0,0,0,0.3)"}} onClick={e => e.stopPropagation()}>
        <div style={{background:dark,color:"#fff",padding:"15px 22px"}}>
          <div style={{fontSize:14,fontWeight:"bold",letterSpacing:1}}>Export Punch List</div>
          <div style={{fontSize:10,opacity:.45,marginTop:2}}>Select categories to include</div>
        </div>
        <div style={{padding:"20px 22px"}}>
          <div style={{fontSize:10,fontWeight:"bold",color:"#aaa",marginBottom:10,textTransform:"uppercase",letterSpacing:.8}}>Categories</div>
          <div style={{display:"flex",flexWrap:"wrap",gap:7,marginBottom:20}}>
            {CATEGORIES.map(cat => {
              const active = exportCats.has(cat.id);
              const count  = ALL_UNITS.reduce((a, u) => a + (punchData[u.unit] || []).filter(i => i.cat === cat.id).length, 0);
              return (
                <button key={cat.id} onClick={() => { setExportCats(prev => { const n = new Set(prev); n.has(cat.id) ? n.delete(cat.id) : n.add(cat.id); return n; }); }}
                  style={{background:active?cat.color:"#f3f3f3",color:active?"#fff":"#aaa",border:"none",borderRadius:20,padding:"5px 13px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif",fontWeight:active?"bold":"normal"}}>
                  {cat.label}{count > 0 ? ` (${count})` : ""}
                </button>
              );
            })}
          </div>
          <div style={{borderTop:"1px solid #eee",paddingTop:14,marginBottom:20}}>
            <label style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:"#555",cursor:"pointer"}}>
              <input type="checkbox" checked={exportOnlyOpen} onChange={e => setExportOnlyOpen(e.target.checked)}/>
              Only include open (incomplete) items
            </label>
          </div>
          <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
            <button onClick={() => setShowExport(false)} style={{background:"#f3f3f3",border:"none",color:"#666",borderRadius:6,padding:"6px 14px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif"}}>Cancel</button>
            <button onClick={doExport} disabled={exportCats.size===0}
              style={{background:exportCats.size===0?"#ccc":gold,border:"none",color:dark,borderRadius:6,padding:"6px 16px",fontSize:12,fontWeight:"bold",cursor:"pointer",fontFamily:"Georgia,serif"}}>
              Download HTML
            </button>
          </div>
          <div style={{fontSize:10,color:"#ccc",marginTop:10,textAlign:"center"}}>Open in browser → File → Print → Save as PDF</div>
        </div>
      </div>
    </div>
  );

  // ── Summary ───────────────────────────────────────────────────────────────
  const SummaryView = () => (
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(252px,1fr))",gap:14,padding:"20px 22px"}}>
      {BUILDINGS.map(bldg => {
        const bItems = bldg.units.reduce((a, u) => a + (punchData[u]?.length || 0), 0);
        const bDone  = bldg.units.reduce((a, u) => a + (punchData[u]?.filter(i => i.done).length || 0), 0);
        return (
          <div key={bldg.id} style={{background:"#fff",border:"1px solid #e4ddd4",borderRadius:10,padding:"13px 15px"}}>
            <div style={{fontWeight:"bold",fontSize:13,color:dark,marginBottom:3}}>{bldg.label} <span style={{fontWeight:"normal",color:"#bbb",fontSize:11}}>— {bldg.type}</span></div>
            <div style={{fontSize:11,color:bDone===bItems&&bItems>0?"#27ae60":gold,marginBottom:8}}>{bDone}/{bItems} done</div>
            {bldg.units.map(unit => {
              const items = punchData[unit] || [];
              const done  = items.filter(i => i.done).length;
              const cc    = {};
              items.forEach(i => { cc[i.cat] = (cc[i.cat] || 0) + 1; });
              return (
                <div key={unit} style={{borderTop:"1px solid #f0ece4",paddingTop:5,marginTop:5}}>
                  <div style={{display:"flex",justifyContent:"space-between"}}>
                    <span style={{fontSize:11,fontWeight:"bold",color:"#444"}}>{unit}</span>
                    <span style={{fontSize:10,color:done===items.length&&items.length>0?"#27ae60":"#ccc"}}>{done}/{items.length}</span>
                  </div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:3}}>
                    {Object.keys(cc).map(cid => <Badge key={cid} catId={cid} />)}
                    {!items.length && <span style={{fontSize:10,color:"#ddd"}}>No items</span>}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  // ── Editor ────────────────────────────────────────────────────────────────
  const EditorView = () => {
    const catsPresent = [...new Set(currentItems.map(i => i.cat))];
    return (
      <div style={{padding:"20px 26px",maxWidth:720}}>
        <div style={{fontSize:19,fontWeight:"bold",color:dark,letterSpacing:1}}>{selUnit}</div>
        <div style={{fontSize:11,color:"#aaa",marginTop:2,marginBottom:16,letterSpacing:.5}}>{unitInfo?.building} · {unitInfo?.type}</div>
        <div style={{display:"flex",gap:7,alignItems:"center",marginBottom:14}}>
          <input ref={inputRef} value={inputText} onChange={e => setInputText(e.target.value)} onKeyDown={handleKey} disabled={translating}
            placeholder="Describe punch item in English…"
            style={{flex:1,border:"1.5px solid #c8c0b0",borderRadius:7,padding:"8px 12px",fontSize:13,fontFamily:"Georgia,serif",background:"#fff",outline:"none",color:dark}}/>
          <select value={inputCat} onChange={e => setInputCat(e.target.value)}
            style={{border:"1.5px solid #c8c0b0",borderRadius:7,padding:"8px 9px",fontSize:11,fontFamily:"Georgia,serif",background:"#fff",color:"#444",cursor:"pointer",outline:"none"}}>
            {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <button onClick={addManual} disabled={translating}
            style={{background:translating?"#a08a3a":dark,border:"none",color:"#fff",borderRadius:7,padding:"8px 16px",fontSize:12,cursor:translating?"wait":"pointer",fontFamily:"Georgia,serif",whiteSpace:"nowrap"}}>
            {translating ? "Translating…" : "+ Add"}
          </button>
        </div>
        {catsPresent.length > 1 && (
          <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
            <button onClick={() => setFilterCat(null)} style={{background:!filterCat?"#555":"#eee",color:!filterCat?"#fff":"#888",border:"none",borderRadius:20,padding:"3px 11px",fontSize:10,cursor:"pointer",fontFamily:"Georgia,serif"}}>All ({currentItems.length})</button>
            {catsPresent.map(cid => {
              const cat   = CAT_MAP[cid];
              const count = currentItems.filter(i => i.cat === cid).length;
              return <button key={cid} onClick={() => setFilterCat(filterCat === cid ? null : cid)}
                style={{background:filterCat===cid?(cat?.color||"#555"):"#eee",color:filterCat===cid?"#fff":"#888",border:"none",borderRadius:20,padding:"3px 11px",fontSize:10,cursor:"pointer",fontFamily:"Georgia,serif",fontWeight:filterCat===cid?"bold":"normal"}}>
                {cat?.label} ({count})</button>;
            })}
          </div>
        )}
        {visibleItems.length === 0 && <div style={{color:"#ccc",fontSize:12,fontStyle:"italic"}}>{filterCat ? "No items in this category." : "No punch items yet."}</div>}
        {visibleItems.map(item => (
          <div key={item.id} style={{background:"#fff",border:"1px solid #e4ddd4",borderRadius:8,padding:"10px 13px",marginBottom:7,display:"flex",gap:9,alignItems:"flex-start",opacity:item.done?.5:1}}>
            <div onClick={() => toggleDone(item.id)}
              style={{width:16,height:16,border:`2px solid ${item.done?"#27ae60":dark}`,borderRadius:3,background:item.done?"#27ae60":"transparent",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0,fontSize:10,marginTop:2}}>
              {item.done && "✓"}
            </div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{marginBottom:4}}><Badge catId={item.cat}/></div>
              <div style={{fontSize:13,color:dark,textDecoration:item.done?"line-through":"none",lineHeight:1.4}}>{item.en}</div>
              <div style={{fontSize:11,color:"#999",fontStyle:"italic",marginTop:2,lineHeight:1.4}}>{item.es}</div>
            </div>
            <button onClick={() => deleteItem(item.id)} style={{background:"none",border:"none",color:"#ddd",cursor:"pointer",fontSize:13,padding:"0 2px",marginLeft:"auto",flexShrink:0}}>✕</button>
          </div>
        ))}
      </div>
    );
  };

  // ── Root ──────────────────────────────────────────────────────────────────
  return (
    <div style={{minHeight:"100vh",background:"#f5f2ed",fontFamily:"'Georgia',serif",display:"flex",flexDirection:"column"}}>
      <div style={{background:dark,color:"#fff",padding:"13px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0,boxShadow:"0 2px 10px rgba(0,0,0,0.35)"}}>
        <div>
          <div style={{fontSize:16,fontWeight:"bold",letterSpacing:2,textTransform:"uppercase"}}>Jericho Village</div>
          <div style={{fontSize:10,opacity:.4,letterSpacing:1.5,marginTop:1}}>Punch List · Bilingual</div>
        </div>
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <div style={{fontSize:11,color:gold,background:"rgba(200,168,75,0.13)",border:"1px solid rgba(200,168,75,0.28)",borderRadius:6,padding:"4px 11px"}}>{totalDone()}/{totalItems()} Done</div>
          {["editor","summary"].map(v => (
            <button key={v} onClick={() => setView(v)}
              style={{background:view===v?"rgba(200,168,75,0.18)":"rgba(255,255,255,0.07)",border:`1px solid ${view===v?"rgba(200,168,75,0.45)":"rgba(255,255,255,0.14)"}`,color:view===v?gold:"rgba(255,255,255,0.68)",borderRadius:6,padding:"5px 12px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif",textTransform:"capitalize"}}>
              {v}
            </button>
          ))}
          <button onClick={() => setShowImport(true)}
            style={{background:"rgba(224,92,138,0.12)",border:"1px solid rgba(224,92,138,0.35)",color:"#e05c8a",borderRadius:6,padding:"5px 12px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif"}}>
            ↑ Import XLSX
          </button>
          <button onClick={() => setShowExport(true)}
            style={{background:gold,border:"none",color:dark,borderRadius:6,padding:"6px 14px",fontSize:11,fontWeight:"bold",cursor:"pointer",fontFamily:"Georgia,serif"}}>
            Export PDF
          </button>
        </div>
      </div>

      {view === "summary" ? (
        <div style={{flex:1,overflowY:"auto"}}><SummaryView /></div>
      ) : (
        <div style={{display:"flex",flex:1,overflow:"hidden",minHeight:0}}>
          <div style={{width:144,background:"#18273a",borderRight:"1px solid rgba(255,255,255,0.06)",overflowY:"auto",flexShrink:0}}>
            {BUILDINGS.map(b => {
              const bI = b.units.reduce((a, u) => a + (punchData[u]?.length || 0), 0);
              const bD = b.units.reduce((a, u) => a + (punchData[u]?.filter(i => i.done).length || 0), 0);
              return (
                <button key={b.id} onClick={() => { setActiveBldg(b.id); setSelUnit(b.units[0]); setFilterCat(null); }}
                  style={{width:"100%",background:activeBldg===b.id?"rgba(200,168,75,0.12)":"transparent",border:"none",borderLeft:activeBldg===b.id?`3px solid ${gold}`:"3px solid transparent",color:activeBldg===b.id?gold:"rgba(255,255,255,0.5)",textAlign:"left",padding:"10px 12px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif"}}>
                  <div style={{fontWeight:"bold"}}>{b.label}</div>
                  <div style={{fontSize:9,opacity:.5,marginTop:1}}>{b.type}</div>
                  {bI > 0 && <div style={{fontSize:9,marginTop:2,color:bD===bI?"#6fcf97":gold}}>{bD}/{bI}</div>}
                </button>
              );
            })}
          </div>
          <div style={{width:134,background:"#ede9e1",borderRight:"1px solid #d5cebe",overflowY:"auto",flexShrink:0}}>
            {bldgUnits.map(unit => {
              const items = punchData[unit] || [];
              const done  = items.filter(i => i.done).length;
              return (
                <button key={unit} onClick={() => { setSelUnit(unit); setFilterCat(null); }}
                  style={{width:"100%",background:selUnit===unit?"#fff":"transparent",border:"none",borderBottom:"1px solid #d5cebe",textAlign:"left",padding:"8px 11px",fontSize:11,cursor:"pointer",fontFamily:"Georgia,serif",color:selUnit===unit?dark:"#777"}}>
                  <div style={{fontWeight:selUnit===unit?"bold":"normal"}}>{unit}</div>
                  {items.length > 0 && <div style={{fontSize:9,marginTop:2,color:done===items.length?"#27ae60":gold}}>{done}/{items.length}</div>}
                </button>
              );
            })}
          </div>
          <div style={{flex:1,overflowY:"auto",minWidth:0}}><EditorView /></div>
        </div>
      )}

      {showImport && <ImportModal />}
      {showExport  && <ExportModal />}
    </div>
  );
}
