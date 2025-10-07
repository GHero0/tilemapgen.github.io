const TILE_SIZE = 8;
let uniqueTiles = [];
let filteredTiles = [];
let filteredUsage = [];
let filteredPositions = [];
let mapping = [];
let usageCount = [];
let tilePositions = [];
let gridDimensions = [0, 0];
let imageName = "";
let heatmapActive = false;
let sourceImage = null;

const canvas = document.getElementById("preview");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const fileInput = document.getElementById("fileInput");
const dropzone = document.getElementById("dropzone");
const canvasContainer = document.getElementById("canvasContainer");

// File input handler
fileInput.addEventListener("change", (e) => {
  if (e.target.files.length > 0) {
    loadImage(e.target.files[0]);
  }
});

// Drag and drop
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer.files.length > 0) {
    loadImage(e.dataTransfer.files[0]);
  }
});

// Controls
document.getElementById("cols").addEventListener("input", (e) => {
  document.getElementById("colsValue").textContent = e.target.value;
  updatePreview();
});

document.getElementById("zoom").addEventListener("input", (e) => {
  document.getElementById("zoomValue").textContent = e.target.value;
  updatePreview();
});

document.getElementById("showGrid").addEventListener("change", updatePreview);

document.querySelectorAll('input[name="filter"]').forEach((radio) => {
  radio.addEventListener("change", applyFilter);
});

document.getElementById("heatmapBtn").addEventListener("click", toggleHeatmap);
document.getElementById("statsBtn").addEventListener("click", showStatistics);
document.getElementById("exportPNG").addEventListener("click", exportPNG);
document.getElementById("exportJSON").addEventListener("click", exportJSON);

// Ctrl+Scroll zoom
canvasContainer.addEventListener("wheel", (e) => {
  if (e.ctrlKey) {
    e.preventDefault();
    const zoomInput = document.getElementById("zoom");
    const currentZoom = parseInt(zoomInput.value);
    const newZoom =
      e.deltaY < 0
        ? Math.min(16, currentZoom + 1)
        : Math.max(1, currentZoom - 1);
    zoomInput.value = newZoom;
    document.getElementById("zoomValue").textContent = newZoom;
    updatePreview();
  }
});

// Tooltip
canvasContainer.addEventListener("mousemove", (e) => {
  if (filteredTiles.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const zoom = parseInt(document.getElementById("zoom").value);
  const cols = parseInt(document.getElementById("cols").value);
  const showGrid = document.getElementById("showGrid").checked;
  const spacing = TILE_SIZE + (showGrid ? 1 : 0);

  const x = Math.floor(
    (e.clientX - rect.left + canvasContainer.scrollLeft) / zoom
  );
  const y = Math.floor(
    (e.clientY - rect.top + canvasContainer.scrollTop) / zoom
  );

  const tileCol = Math.floor(x / spacing);
  const tileRow = Math.floor(y / spacing);

  const gridIndex = tileRow * cols + tileCol;

  // ✅ bail out if hovering beyond actual tiles
  if (
    tileCol < 0 ||
    tileRow < 0 ||
    tileCol >= cols ||
    gridIndex >= filteredTiles.length
  ) {
    document.getElementById("tooltip").style.display = "none";
    return;
  }

  const usage = filteredUsage[gridIndex];
  const pos = filteredPositions[gridIndex];

  const tooltip = document.getElementById("tooltip");
  tooltip.textContent = `Tile #${gridIndex}\nUsage: ${usage}x\nFirst at: (${pos[0]}, ${pos[1]})`;
  tooltip.style.display = "block";
  tooltip.style.left = e.clientX + 15 + "px";
  tooltip.style.top = e.clientY + 15 + "px";
});

canvasContainer.addEventListener("mouseleave", () => {
  document.getElementById("tooltip").style.display = "none";
});

function loadImage(file) {
  dropzone.style.display = "none";
  document.getElementById("statusBar").textContent = "Loading image...";

  imageName = file.name;
  const reader = new FileReader();

  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      sourceImage = img;
      processImage(img);
    };
    img.src = e.target.result;
  };

  reader.readAsDataURL(file);
}

function processImage(img) {
  const tiles = [];
  const positions = [];
  const w = img.width;
  const h = img.height;

  gridDimensions = [Math.floor(w / TILE_SIZE), Math.floor(h / TILE_SIZE)];

  const tempCanvas = document.createElement("canvas");
  const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
  tempCanvas.width = w;
  tempCanvas.height = h;
  tempCtx.drawImage(img, 0, 0);

  for (let y = 0; y < h; y += TILE_SIZE) {
    for (let x = 0; x < w; x += TILE_SIZE) {
      const tileData = tempCtx.getImageData(x, y, TILE_SIZE, TILE_SIZE);
      tiles.push(tileData);
      positions.push([Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)]);
    }
  }

  uniqueTiles = [];
  mapping = [];
  usageCount = [];
  tilePositions = [];

  const totalTiles = tiles.length;
  let processed = 0;

  function processNextTile() {
    if (processed >= totalTiles) {
      finishProcessing(img, totalTiles);
      return;
    }

    const tile = tiles[processed];
    const pos = positions[processed];
    let found = false;

    for (let i = 0; i < uniqueTiles.length; i++) {
      if (tilesEqual(tile, uniqueTiles[i])) {
        mapping.push(i);
        usageCount[i]++;
        found = true;
        break;
      }
    }

    if (!found) {
      uniqueTiles.push(tile);
      mapping.push(uniqueTiles.length - 1);
      usageCount.push(1);
      tilePositions.push(pos);

      // Animate: update preview with new tile
      updatePreviewDuringProcessing();
    }

    processed++;
    const percent = (processed / totalTiles) * 100;
    document.getElementById("progressBar").style.width = percent + "%";
    document.getElementById(
      "statusBar"
    ).textContent = `Processing: ${percent.toFixed(0)}% | Found ${
      uniqueTiles.length
    } unique tiles`;

    setTimeout(processNextTile, 5); // 5ms delay for animation
  }

  processNextTile();
}

function finishProcessing(img, totalTiles) {
  document.getElementById("progressBar").style.width = "0%";

  filteredTiles = [...uniqueTiles];
  filteredUsage = [...usageCount];
  filteredPositions = [...tilePositions];

  const compression = ((1 - uniqueTiles.length / totalTiles) * 100).toFixed(1);
  const rareTiles = usageCount.filter((c) => c <= 2).length;
  const commonTiles = usageCount.filter((c) => c > 2).length;
  const maxUsage = Math.max(...usageCount);
  const avgUsage = (totalTiles / uniqueTiles.length).toFixed(1);

  document.getElementById("infoPanel").textContent = `IMAGE DETAILS
------------------------------
Filename: ${imageName}
Dimensions: ${img.width}x${img.height} px
Source Grid: ${gridDimensions[0]}x${gridDimensions[1]}

TILE ANALYSIS
------------------------------
Total Tiles: ${totalTiles}
Unique Tiles: ${uniqueTiles.length}
Compression: ${compression}%

USAGE STATISTICS
------------------------------
Avg Usage: ${avgUsage}x
Max Usage: ${maxUsage}x
Rare Tiles: ${rareTiles}
Common Tiles: ${commonTiles}`;

  document.getElementById("exportPNG").disabled = false;
  document.getElementById("exportJSON").disabled = false;
  document.getElementById("heatmapBtn").disabled = false;
  document.getElementById("statsBtn").disabled = false;

  updatePreview();
  document.getElementById(
    "statusBar"
  ).textContent = `Analysis complete: ${uniqueTiles.length} unique tiles found`;
}

function getTileVariants(tileData) {
  const variants = [];
  const size = TILE_SIZE;

  // Helper to create ImageData from array
  function createImageData(data) {
    const imgData = ctx.createImageData(size, size);
    for (let i = 0; i < data.length; i++) {
      imgData.data[i] = data[i];
    }
    return imgData;
  }

  // Helper to rotate 90 degrees clockwise
  function rotate90(data) {
    const result = new Uint8ClampedArray(data.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const srcIdx = (y * size + x) * 4;
        const dstIdx = (x * size + (size - 1 - y)) * 4;
        result[dstIdx] = data[srcIdx];
        result[dstIdx + 1] = data[srcIdx + 1];
        result[dstIdx + 2] = data[srcIdx + 2];
        result[dstIdx + 3] = data[srcIdx + 3];
      }
    }
    return result;
  }

  // Helper to flip horizontally
  function flipH(data) {
    const result = new Uint8ClampedArray(data.length);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const srcIdx = (y * size + x) * 4;
        const dstIdx = (y * size + (size - 1 - x)) * 4;
        result[dstIdx] = data[srcIdx];
        result[dstIdx + 1] = data[srcIdx + 1];
        result[dstIdx + 2] = data[srcIdx + 2];
        result[dstIdx + 3] = data[srcIdx + 3];
      }
    }
    return result;
  }

  const original = new Uint8ClampedArray(tileData.data);

  // Original
  variants.push(original);

  // 90, 180, 270 rotations
  let rotated = rotate90(original);
  variants.push(rotated);
  rotated = rotate90(rotated);
  variants.push(rotated);
  rotated = rotate90(rotated);
  variants.push(rotated);

  // Flipped horizontally
  const flipped = flipH(original);
  variants.push(flipped);

  // Flipped + rotations
  rotated = rotate90(flipped);
  variants.push(rotated);
  rotated = rotate90(rotated);
  variants.push(rotated);
  rotated = rotate90(rotated);
  variants.push(rotated);

  return variants;
}

function tilesEqual(tile1, tile2) {
  const variants = getTileVariants(tile2);
  const data1 = tile1.data;

  for (let variant of variants) {
    let match = true;
    for (let i = 0; i < data1.length; i++) {
      if (data1[i] !== variant[i]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function updatePreviewDuringProcessing() {
  if (uniqueTiles.length === 0) return;

  const cols = parseInt(document.getElementById("cols").value);
  const border = 1;

  const rows = Math.ceil(uniqueTiles.length / cols);
  const width = cols * TILE_SIZE + (cols - 1) * border;
  const height = rows * TILE_SIZE + (rows - 1) * border;

  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = "#1e1e1e";
  ctx.fillRect(0, 0, width, height);

  uniqueTiles.forEach((tile, i) => {
    const x = (i % cols) * (TILE_SIZE + border);
    const y = Math.floor(i / cols) * (TILE_SIZE + border);
    ctx.putImageData(tile, x, y);
  });

  const zoom = parseInt(document.getElementById("zoom").value);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  canvas.style.transform = `scale(${zoom})`;
}

function updatePreview() {
  if (filteredTiles.length === 0) return;

  const cols = parseInt(document.getElementById("cols").value);
  const showGrid = document.getElementById("showGrid").checked;
  const zoom = parseInt(document.getElementById("zoom").value);
  const border = showGrid ? 1 : 0;

  const rows = Math.ceil(filteredTiles.length / cols);
  const width = cols * TILE_SIZE + (cols - 1) * border;
  const height = rows * TILE_SIZE + (rows - 1) * border;

  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = "#1e1e1e";
  ctx.fillRect(0, 0, width, height);

  filteredTiles.forEach((tile, i) => {
    const x = (i % cols) * (TILE_SIZE + border);
    const y = Math.floor(i / cols) * (TILE_SIZE + border);

    ctx.putImageData(tile, x, y);

    if (heatmapActive) {
      const count = filteredUsage[i];
      const maxCount = Math.max(...filteredUsage);
      let color;
      if (count <= 2) color = "rgba(255, 0, 0, 0.5)";
      else if (count <= maxCount / 2) color = "rgba(255, 255, 0, 0.5)";
      else color = "rgba(0, 255, 0, 0.5)";

      ctx.fillStyle = color;
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
    }
  });

  canvas.style.width = width * zoom + "px";
  canvas.style.height = height * zoom + "px";
}

function applyFilter() {
  const filter = document.querySelector('input[name="filter"]:checked').value;

  if (filter === "all") {
    filteredTiles = [...uniqueTiles];
    filteredUsage = [...usageCount];
    filteredPositions = [...tilePositions];
  } else if (filter === "rare") {
    filteredTiles = uniqueTiles.filter((_, i) => usageCount[i] <= 2);
    filteredUsage = usageCount.filter((c) => c <= 2);
    filteredPositions = tilePositions.filter((_, i) => usageCount[i] <= 2);
  } else if (filter === "common") {
    filteredTiles = uniqueTiles.filter((_, i) => usageCount[i] > 2);
    filteredUsage = usageCount.filter((c) => c > 2);
    filteredPositions = tilePositions.filter((_, i) => usageCount[i] > 2);
  }

  updatePreview();
  document.getElementById("statusBar").textContent = `Filter: ${
    filter.charAt(0).toUpperCase() + filter.slice(1)
  } - Showing ${filteredTiles.length} tiles`;
}

function toggleHeatmap() {
  heatmapActive = !heatmapActive;
  const btn = document.getElementById("heatmapBtn");

  if (heatmapActive) {
    btn.textContent = "Normal View";
    document.getElementById("statusBar").textContent =
      "Heat map: Red=Rare, Yellow=Medium, Green=Frequent";
  } else {
    btn.textContent = "Heat Map View";
    document.getElementById(
      "statusBar"
    ).textContent = `Normal view | ${filteredTiles.length} tiles displayed`;
  }

  updatePreview();
}

function showStatistics() {
  const totalTiles = mapping.length;
  const uniqueCount = uniqueTiles.length;
  const avgUsage = (totalTiles / uniqueCount).toFixed(2);
  const maxUsage = Math.max(...usageCount);
  const minUsage = Math.min(...usageCount);
  const rareTiles = usageCount.filter((c) => c <= 2).length;
  const commonTiles = usageCount.filter((c) => c > 2).length;
  const cols = parseInt(document.getElementById("cols").value);
  const rows = Math.ceil(uniqueCount / cols);

  let statsText = `
TILE ANALYSIS REPORT
=============================================

Image: ${imageName}
Source Grid: ${gridDimensions[0]} x ${gridDimensions[1]}

EXPORT CONFIGURATION
---------------------------------------------
Tilemap Grid: ${cols} cols × ${rows} rows
Export Size: ${cols * TILE_SIZE}×${rows * TILE_SIZE} pixels
Tile Size: ${TILE_SIZE}×${TILE_SIZE} pixels

SUMMARY
---------------------------------------------
Total Tiles: ${totalTiles}
Unique Tiles: ${uniqueCount}
Compression Ratio: ${((1 - uniqueCount / totalTiles) * 100).toFixed(1)}%

USAGE STATISTICS
---------------------------------------------
Average Usage: ${avgUsage} times
Maximum Usage: ${maxUsage} times
Minimum Usage: ${minUsage} times

Rare Tiles (≤2 uses): ${rareTiles}
Common Tiles (>2 uses): ${commonTiles}

TOP 10 MOST USED TILES
---------------------------------------------
`;

  const sorted = usageCount
    .map((count, idx) => ({ idx, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  sorted.forEach((item, rank) => {
    const percentage = ((item.count / totalTiles) * 100).toFixed(1);
    const pos = tilePositions[item.idx];
    statsText += `#${(rank + 1).toString().padStart(2)}  Tile ${item.idx
      .toString()
      .padStart(3)}: ${item.count
      .toString()
      .padStart(4)} uses (${percentage.padStart(5)}%) at (${pos[0]},${
      pos[1]
    })\n`;
  });

  document.getElementById("statsContent").textContent = statsText;
  document.getElementById("statsModal").style.display = "flex";
}

function closeStats() {
  document.getElementById("statsModal").style.display = "none";
}

function exportPNG() {
  const cols = parseInt(document.getElementById("cols").value);
  const rows = Math.ceil(uniqueTiles.length / cols);
  const width = cols * TILE_SIZE;
  const height = rows * TILE_SIZE;

  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = width;
  exportCanvas.height = height;
  const exportCtx = exportCanvas.getContext("2d");

  exportCtx.fillStyle = "black";
  exportCtx.fillRect(0, 0, width, height);

  uniqueTiles.forEach((tile, i) => {
    const x = (i % cols) * TILE_SIZE;
    const y = Math.floor(i / cols) * TILE_SIZE;
    exportCtx.putImageData(tile, x, y);
  });

  exportCanvas.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tileset_${cols}x${rows}_${imageName}`;
    a.click();
    URL.revokeObjectURL(url);

    document.getElementById(
      "statusBar"
    ).textContent = `Exported: ${cols}x${rows} grid, ${uniqueTiles.length} tiles, ${width}x${height}px`;
  });
}

function exportJSON() {
  const gridWidth = gridDimensions[0];
  const gridHeight = gridDimensions[1];
  const tileGrid = [];

  for (let y = 0; y < gridHeight; y++) {
    const row = [];
    for (let x = 0; x < gridWidth; x++) {
      const idx = y * gridWidth + x;
      row.push(idx < mapping.length ? mapping[idx] : 0);
    }
    tileGrid.push(row);
  }

  const data = {
    source_image: imageName,
    tile_size: TILE_SIZE,
    grid_dimensions: { width: gridWidth, height: gridHeight },
    unique_tiles_count: uniqueTiles.length,
    tile_grid: tileGrid,
    tile_usage: usageCount,
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tilemap_${imageName.replace(/\.[^.]+$/, "")}.json`;
  a.click();
  URL.revokeObjectURL(url);

  document.getElementById(
    "statusBar"
  ).textContent = `Exported tile map JSON: ${gridWidth}x${gridHeight}`;
}
