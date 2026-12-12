// Place square footprints without changing the DOM or keyboard order.
let boardEl = null,
  mainEl = null,
  fitRaf = 0,
  lastLayoutKey = "",
  lastBoardNodes = [];

function cancelFitBoard() {
  if (fitRaf) {
    cancelAnimationFrame(fitRaf);
    fitRaf = 0;
  }
}

function scheduleFitBoard() {
  if (fitRaf) return;
  fitRaf = requestAnimationFrame(() => {
    fitRaf = 0;
    fitBoard();
  });
}

function fitBoard() {
  cancelFitBoard();
  const board = (boardEl ||= document.getElementById("groups"));
  const main = (mainEl ||= board.parentElement);
  const nodes = [...board.querySelectorAll(".tile,.direction-strip")];
  if (!nodes.length) {
    lastLayoutKey = "";
    lastBoardNodes = [];
    board.style.gridTemplateColumns = "";
    board.style.gridTemplateRows = "";
    return;
  }
  if (!main.clientWidth || !main.clientHeight) {
    lastLayoutKey = "";
    lastBoardNodes = [];
    return;
  }
  const { tile, gap, icon, autoFit } = ToolState.data.appearance;
  const width = Math.max(1, main.clientWidth - 16),
    height = Math.max(1, main.clientHeight - 10);
  const layoutKey =
    width + "|" + height + "|" + tile + "|" + gap + "|" + icon + "|" + (autoFit ? 1 : 0);
  if (
    layoutKey === lastLayoutKey &&
    nodes.length === lastBoardNodes.length &&
    nodes.every((n, i) => n === lastBoardNodes[i])
  ) {
    return;
  }
  lastLayoutKey = layoutKey;
  lastBoardNodes = nodes;
  const horizontal = width > height * 1.2;
  const spatial = nodes.map(n=>n.dataset.id==="align" || n.dataset.id==="anchor");
  const large = nodes.map(n=>n.classList.contains("wide"));
  function pack(lanes,across,padSpan) {
    const occupied=new Set(), nextCell=[], boxes=[];
    let length=1;
    for (let i=0;i<nodes.length;i++) {
      const span=spatial[i]?padSpan:large[i]?2:1;
      let cell=nextCell[span] || 0, lane, line;
      while (true) {
        lane=cell%lanes; line=Math.floor(cell/lanes);
        let free=lane+span<=lanes;
        for(let v=0;free && v<span;v++) for(let u=0;free && u<span;u++)
          free=!occupied.has((line+v)*lanes+lane+u);
        if(free)break;
        cell++;
      }
      nextCell[span]=cell+1;
      for(let v=0;v<span;v++) for(let u=0;u<span;u++)occupied.add((line+v)*lanes+lane+u);
      boxes.push(across?[line,lane,span]:[lane,line,span]);
      length=Math.max(length,line+span);
    }
    const cols=across?length:lanes,rows=across?lanes:length;
    const side=Math.min((width-gap*(cols-1))/cols,(height-gap*(rows-1))/rows);
    return {boxes,cols,rows,side,across};
  }
  const hasPad=spatial.includes(true), minLanes=hasPad || large.includes(true)?2:1;
  const cross=horizontal?height:width;
  let best=null;
  if(autoFit){
    const limit=Math.min(48,Math.max(minLanes,Math.floor((cross+gap)/(Math.min(32,tile)+gap))),nodes.length*2);
    for(let lanes=minLanes;lanes<=limit;lanes++){
      const option=pack(lanes,horizontal,2);
      if(!best || option.side>best.side)best=option;
    }
  }
  let side;
  if(best && best.side>=Math.min(32,tile) && (!hasPad || best.side*2+gap>=64)){
    side=Math.min(best.side,Math.max(140,tile));
  } else {
    // If the board cannot fit, wrap in the available width and allow vertical scrolling.
    const desired=autoFit?Math.min(32,tile):tile;
    const initial=Math.max(1,Math.min(desired,(width-gap*(minLanes-1))/minLanes));
    const padSpan=hasPad?Math.max(2,Math.ceil((64+gap)/(initial+gap))):2;
    const needed=hasPad?padSpan:minLanes;
    side=Math.max(1,Math.min(initial,(width-gap*(needed-1))/needed));
    const lanesFor=extent=>Math.max(needed,Math.floor((extent+gap)/(side+gap)));
    best=pack(lanesFor(width),false,padSpan);
    if(horizontal && height>=needed*side+(needed-1)*gap){
      const across=pack(lanesFor(height),true,padSpan);
      if(across.cols*side+(across.cols-1)*gap<=width)best=across;
    }
  }
  // Same CSS track length on both axes, including the last cell at fractional DPI.
  side=Math.floor(side*64)/64;
  board.dataset.flow=best.across?"horizontal":"vertical";
  board.style.gridTemplateColumns="repeat("+best.cols+", "+side+"px)";
  board.style.gridTemplateRows="repeat("+best.rows+", "+side+"px)";
  board.style.setProperty("--board-glyph",Math.min(side*.94,icon*(autoFit?side/tile:1))+"px");
  for (const [i,node] of nodes.entries()) {
    const [x,y,span]=best.boxes[i];
    if (node.dataset.id?.startsWith("saved.")) {
      node.classList.toggle("show-badge", side * span + gap * (span - 1) >= 44);
    }
    if(node.dataset.id==="align"){
      const pad=side*span+gap*(span-1);
      node.style.setProperty("--ref-font",Math.max(8,Math.min(16,pad*.105))+"px");
    }
    node.style.gridArea=(y+1)+" / "+(x+1)+" / span "+span+" / span "+span;
  }
}
