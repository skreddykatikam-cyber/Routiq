async function fetchJSON(url, opts){
  const r = await fetch(url, opts);
  if(!r.ok) throw new Error(await r.text());
  return r.json();
}

function fitCanvas(canvas){
  const rect = canvas.parentElement.getBoundingClientRect();
  canvas.width = Math.max(600, Math.floor(rect.width));
  canvas.height = 600;
}

function clearCanvas(ctx, canvas){
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0,0,canvas.width,canvas.height);
}

function drawGraphOnCanvas(ctx, canvas, data, opts={}){
  const nodes = data.nodes || {};
  const edges = data.edges || [];
  const path = new Set((data.path||[]).map(String));
  const visitedSet = new Set((opts.visited||[]).map(String));

  // compute data bounds
  const names = Object.keys(nodes);
  let xs = [], ys = [];
  for(const n of names){ xs.push(nodes[n][0]); ys.push(nodes[n][1]); }
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);

  const padding = 40;
  const cx = canvas.width/2, cy = canvas.height/2;

  // baseScale maps data units to pixels to fit whole graph
  const xSpan = Math.max(1, maxX - minX);
  const ySpan = Math.max(1, maxY - minY);
  const scaleX = (canvas.width - 2*padding) / xSpan;
  const scaleY = (canvas.height - 2*padding) / ySpan;
  const baseScale = Math.min(scaleX, scaleY);

  const zoom = parseFloat(opts.zoom || 1.6);
  const scale = baseScale * zoom;

  let panX = opts.panX ?? (minX + maxX)/2;
  let panY = opts.panY ?? (minY + maxY)/2;

  // helper to convert data->canvas coords
  const toCanvas = (x,y)=>{
    return [ (x - panX)*scale + cx, (y - panY)*scale + cy ];
  };

  clearCanvas(ctx, canvas);

  // draw edges
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = '#465569';
  for(const e of edges){
    const [x1,y1] = toCanvas(nodes[e.u][0], nodes[e.u][1]);
    const [x2,y2] = toCanvas(nodes[e.v][0], nodes[e.v][1]);
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
  }

  // draw path edges highlighted
  if(opts.pathArray && opts.pathArray.length>1){
    ctx.lineWidth = 3.0; ctx.strokeStyle = '#ef4444';
    for(let i=0;i<opts.pathArray.length-1;i++){
      const a = opts.pathArray[i], b = opts.pathArray[i+1];
      if(!nodes[a]||!nodes[b]) continue;
      const [x1,y1] = toCanvas(nodes[a][0], nodes[a][1]);
      const [x2,y2] = toCanvas(nodes[b][0], nodes[b][1]);
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    }
  }

  // draw nodes
  for(const n of names){
    const [x,y] = toCanvas(nodes[n][0], nodes[n][1]);
    let fill = '#475569';
    if(opts.currentNode === n) fill = '#22c55e';
    else if(path.has(n)) fill = '#ef4444';
    else if(visitedSet.has(n)) fill = '#f59e0b';

    ctx.beginPath(); ctx.arc(x,y, Math.max(4, 8*Math.log10(1000)), 0, Math.PI*2); ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = '#0b1120'; ctx.stroke();
  }

  // draw labels for path nodes and current node
  ctx.font = '12px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for(const n of names){
    if(path.has(n) || opts.currentNode === n){
      const [x,y] = toCanvas(nodes[n][0], nodes[n][1]);
      // outline for readability
      ctx.lineWidth = 4; ctx.strokeStyle = '#0b1220'; ctx.strokeText(n, x, y - 14);
      ctx.fillStyle = 'white'; ctx.fillText(n, x, y - 14);
    }
  }
}

async function init(){
  const cities = await fetchJSON('/cities');
  const s = document.getElementById('source');
  const d = document.getElementById('destination');
  cities.forEach(c=>{ const o1=new Option(c,c); const o2=new Option(c,c); s.add(o1); d.add(o2); });
  s.selectedIndex = 0; d.selectedIndex = cities.length-1;

  const canvas = document.getElementById('graphCanvas');
  fitCanvas(canvas);
  const ctx = canvas.getContext('2d');
  let currentGraph = null;
  let pan = {x:null,y:null};

  window.addEventListener('resize', ()=>{ fitCanvas(canvas); if(currentGraph) drawGraphOnCanvas(ctx, canvas, currentGraph, {zoom: document.getElementById('zoom').value, panX: pan.x, panY: pan.y, pathArray: currentGraph.path, currentNode: null}); });

  const zoomEl = document.getElementById('zoom');

  async function loadAndRender(source, destination){
    const q = new URLSearchParams(); if(source) q.set('source', source); if(destination) q.set('destination', destination);
    const data = await fetchJSON('/graph_data?'+q.toString());
    currentGraph = data;
    // reset pan to center based on data bounds
    const xs = Object.values(data.nodes).map(p=>p[0]); const ys = Object.values(data.nodes).map(p=>p[1]);
    pan.x = (Math.min(...xs)+Math.max(...xs))/2; pan.y = (Math.min(...ys)+Math.max(...ys))/2;
    drawGraphOnCanvas(ctx, canvas, data, {zoom: zoomEl.value, panX: pan.x, panY: pan.y, pathArray: data.path});
    return data;
  }

  document.getElementById('find').addEventListener('click', async ()=>{
    const source = s.value, destination = d.value;
    try{
      const data = await loadAndRender(source, destination);
      document.getElementById('output').textContent = JSON.stringify({path:data.path, visited:data.visited}, null, 2);
      // animate traversal client-side
      const visited = data.visited || [];
      let i = 0; if(window._animInterval) clearInterval(window._animInterval);
      function frame(){
        const vis = visited.slice(0, i+1);
        const current = vis.length? vis[vis.length-1]: null;
        drawGraphOnCanvas(ctx, canvas, data, {zoom: zoomEl.value, panX: pan.x, panY: pan.y, pathArray: data.path, visited: vis, currentNode: current});
        i += 1; if(i>visited.length){ clearInterval(window._animInterval); window._animInterval=null; }
      }
      frame(); window._animInterval = setInterval(frame, 500);
    }catch(e){ document.getElementById('output').textContent = 'Error: '+e.message; }
  });

  document.getElementById('reset').addEventListener('click', ()=>{ zoomEl.value = 1.6; loadAndRender(s.value, d.value); document.getElementById('output').textContent='Run a search to see results here.'; });

  // click-to-zoom pointer-anchored
  canvas.addEventListener('click', (ev)=>{
    if(!currentGraph) return;
    const rect = canvas.getBoundingClientRect(); const cx = canvas.width/2, cy = canvas.height/2;
    const x = ev.clientX - rect.left; const y = ev.clientY - rect.top;
    // compute data coords of click
    const xs = Object.values(currentGraph.nodes).map(p=>p[0]); const ys = Object.values(currentGraph.nodes).map(p=>p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const padding = 40; const xSpan = Math.max(1, maxX-minX); const ySpan = Math.max(1, maxY-minY);
    const scaleX = (canvas.width - 2*padding) / xSpan; const scaleY = (canvas.height - 2*padding) / ySpan; const baseScale = Math.min(scaleX, scaleY);
    const currentZoom = parseFloat(zoomEl.value); const scale = baseScale * currentZoom;
    const dataX = (x - cx)/scale + pan.x; const dataY = (y - cy)/scale + pan.y;
    const newZoom = Math.min(parseFloat(zoomEl.max), currentZoom * 1.2);
    const newScale = baseScale * newZoom;
    // adjust pan so dataX maps to same canvas x
    pan.x = dataX - (x - cx)/newScale; pan.y = dataY - (y - cy)/newScale;
    zoomEl.value = newZoom;
    drawGraphOnCanvas(ctx, canvas, currentGraph, {zoom: zoomEl.value, panX: pan.x, panY: pan.y, pathArray: currentGraph.path});
  });

  // initial render
  await loadAndRender(s.value, d.value);
}

init().catch(err=>{ document.getElementById('output').textContent = 'Init error: '+err.message; console.error(err); });