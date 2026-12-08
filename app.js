const STORAGE = {
  history: "ojeda_maquisteel_history_v2",
  state: "ojeda_maquisteel_state_v2"
};

const baseOrigins = [
  { name: "Capacidad interna", supply: 80, key: "I" },
  { name: "Horas extra", supply: 25, key: "E" },
  { name: "Maquila externa", supply: 35, key: "M" }
];

const baseDestinations = [
  { name: "Pedido A", demand: 50 },
  { name: "Pedido B", demand: 45 },
  { name: "Pedido C", demand: 40 },
  { name: "No asignada (Ficticio)", demand: 5 }
];

const baseCosts = [
  [1, 2, 3, 0],
  [2, 3, 4, 0],
  [3, 1.5, 2.5, 0]
];

const baseAllocation = [
  [30, 45, 5, 0],
  [20, 0, 0, 5],
  [0, 0, 35, 0]
];

let origins = clone(baseOrigins);
let destinations = clone(baseDestinations);
let costs = clone(baseCosts);
let allocation = clone(baseAllocation);
let editParamsMode = false;
let history = [];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function money(value) {
  return `$${Number(value).toFixed(2)}`;
}

function computeTotalCost(costMatrix, allocMatrix) {
  let sum = 0;
  for (let r = 0; r < costMatrix.length; r++) {
    for (let c = 0; c < costMatrix[r].length; c++) {
      sum += allocMatrix[r][c] * costMatrix[r][c];
    }
  }
  return sum;
}

function load() {
  try {
    const savedHistory = JSON.parse(localStorage.getItem(STORAGE.history));
    if (Array.isArray(savedHistory)) history = savedHistory;

  } catch (_) {
    history = [];
  }

  renderMatrix();
  updateResults();
  renderHistory();
}

function record(action, detail) {
  history.unshift({
    date: new Date().toLocaleString("es-MX"),
    user: "Usuario",
    action,
    detail
  });
  history = history.slice(0, 100);
  localStorage.setItem(STORAGE.history, JSON.stringify(history));
  renderHistory();
}

function renderMatrix() {
  const head = document.getElementById("matrix-head");
  head.innerHTML = `<th>Origen / Oferta</th>` +
    destinations.map((d, c) => {
      const demandHtml = editParamsMode && c < 3
        ? `<small><input class="param-input demand-input" type="number" min="0" step="1" value="${d.demand}" data-col="${c}" aria-label="Demanda ${d.name}"> h</small>`
        : `<small>${d.demand} h</small>`;
      return `<th>${d.name}${demandHtml}</th>`;
    }).join("") +
    `<th>Total asignado</th>`;

  const body = document.getElementById("matrix-body");
  body.innerHTML = origins.map((origin, r) => {
    const total = allocation[r].reduce((sum, v) => sum + v, 0);
    const supplyHtml = editParamsMode
      ? `<span class="source-supply"><input class="param-input supply-input" type="number" min="0" step="1" value="${origin.supply}" data-row="${r}" aria-label="Oferta ${origin.name}"> h disp.</span>`
      : `<span class="source-supply">${origin.supply} h disponibles</span>`;

    const cells = destinations.map((_, c) => {
      const costHtml = editParamsMode && c < 3
        ? `<span class="cost-label">$ <input class="param-input cost-input" type="number" min="0" step="0.25" value="${costs[r][c]}" data-row="${r}" data-col="${c}" aria-label="Costo ${origin.name} a ${destinations[c].name}"> /h</span>`
        : `<span class="cost-label">${money(costs[r][c])} / h</span>`;

      return `
        <td>
          ${costHtml}
          <input class="allocation-input" type="number" min="0" step="1" value="${allocation[r][c]}" data-row="${r}" data-col="${c}" aria-label="Horas de ${origin.name} a ${destinations[c].name}">
        </td>`;
    }).join("");

    return `<tr><td><span class="source-name">${origin.name}</span>${supplyHtml}</td>${cells}<td>${total} h</td></tr>`;
  }).join("");

  body.querySelectorAll(".allocation-input").forEach(input => {
    input.addEventListener("change", event => {
      const r = Number(event.target.dataset.row);
      const c = Number(event.target.dataset.col);
      allocation[r][c] = Math.max(0, Number(event.target.value) || 0);
      renderMatrix();
      updateResults();
      record("Asignación manual", `${origins[r].name} → ${destinations[c].name}: ${allocation[r][c]} h`);
    });
  });

  if (editParamsMode) {
    head.querySelectorAll(".demand-input").forEach(input => {
      input.addEventListener("change", event => {
        const c = Number(event.target.dataset.col);
        destinations[c].demand = Math.max(0, Number(event.target.value) || 0);
        autoBalanceDummy();
        renderMatrix();
        updateResults();
      });
    });

    body.querySelectorAll(".supply-input").forEach(input => {
      input.addEventListener("change", event => {
        const r = Number(event.target.dataset.row);
        origins[r].supply = Math.max(0, Number(event.target.value) || 0);
        autoBalanceDummy();
        renderMatrix();
        updateResults();
      });
    });

    body.querySelectorAll(".cost-input").forEach(input => {
      input.addEventListener("change", event => {
        const r = Number(event.target.dataset.row);
        const c = Number(event.target.dataset.col);
        costs[r][c] = Math.max(0, Number(event.target.value) || 0);
        if (r === 2 && c === 2) {
          document.getElementById("sensitivity-range").value = Math.round(costs[2][2] * 100);
        }
        renderMatrix();
        updateResults();
      });
    });
  }
}

function autoBalanceDummy() {
  const totalSupply = origins.reduce((s, o) => s + o.supply, 0);
  const realDemand = destinations.slice(0, 3).reduce((s, d) => s + d.demand, 0);
  destinations[3].demand = Math.max(0, totalSupply - realDemand);
}

function updateResults() {
  let totalCost = 0;
  let demandCovered = 0;
  let idle = 0;
  const violations = [];

  const totalSupply = origins.reduce((sum, origin) => sum + origin.supply, 0);
  const realDemandTarget = destinations.slice(0, 3).reduce((sum, d) => sum + d.demand, 0);

  if (totalSupply < realDemandTarget) {
    violations.push(`Déficit de capacidad: oferta (${totalSupply} h) menor a demanda (${realDemandTarget} h)`);
  }

  origins.forEach((origin, r) => {
    const rowTotal = allocation[r].reduce((sum, v) => sum + v, 0);
    if (rowTotal > origin.supply) violations.push(`${origin.name} excede ${origin.supply} h`);
    allocation[r].forEach((value, c) => {
      totalCost += value * costs[r][c];
      if (c < 3) demandCovered += value;
      else idle += value;
    });
  });

  destinations.forEach((destination, c) => {
    const columnTotal = allocation.reduce((sum, row) => sum + row[c], 0);
    if (columnTotal !== destination.demand) {
      violations.push(`${destination.name}: ${columnTotal} de ${destination.demand} h`);
    }
  });

  const utilization = totalSupply ? (demandCovered / totalSupply) * 100 : 0;
  const idlePct = totalSupply ? (idle / totalSupply) * 100 : 0;

  document.getElementById("kpi-cost").textContent = money(totalCost);
  document.getElementById("kpi-demand").textContent = `${demandCovered} h`;
  document.getElementById("kpi-demand-total").textContent = `de ${realDemandTarget} h requeridas`;
  document.getElementById("kpi-util").textContent = `${utilization.toFixed(2)}%`;
  document.getElementById("util-bar").style.width = `${Math.min(utilization, 100)}%`;
  document.getElementById("kpi-idle").textContent = `${idle} h`;
  document.getElementById("kpi-idle-pct").textContent = `${idlePct.toFixed(2)}% de la oferta total`;

  const validation = document.getElementById("validation");
  validation.classList.toggle("error", violations.length > 0);
  validation.textContent = violations.length
    ? `Revisar restricciones: ${violations.join(" · ")}`
    : `Modelo balanceado (${totalSupply} h oferta = ${realDemandTarget} h pedidos + ${destinations[3].demand} h ficticia) · Demanda cubierta al 100%.`;

  renderAllocationChart();
  renderOriginBreakdown(demandCovered);
  updateSensitivity(totalCost);
  return { totalCost, demandCovered, idle, violations };
}

function renderAllocationChart() {
  const chart = document.getElementById("allocation-chart");
  chart.innerHTML = destinations.map((destination, c) => {
    const denom = destination.demand || 1;
    const segments = origins.map((origin, r) => {
      const value = allocation[r][c];
      return value
        ? `<i class="bar-segment bar-${origin.key}" style="width:${(value / denom) * 100}%" title="${origin.name}: ${value} h"></i>`
        : "";
    }).join("");
    const assigned = allocation.reduce((sum, row) => sum + row[c], 0);
    return `<div class="chart-row"><label>${destination.name}<small>${assigned} de ${destination.demand} h</small></label><div class="bar-track">${segments || '<span class="bar-empty">Sin asignación</span>'}</div></div>`;
  }).join("");
}

function renderOriginBreakdown(demandCovered) {
  const container = document.getElementById("origin-breakdown");
  if (!container) return;
  container.innerHTML = origins.map((origin, r) => {
    const productiveHours = allocation[r].slice(0, 3).reduce((sum, v) => sum + v, 0);
    const totalHours = allocation[r].reduce((sum, v) => sum + v, 0);
    const subtotal = allocation[r].reduce((sum, v, c) => sum + v * costs[r][c], 0);
    const share = demandCovered > 0 ? ((productiveHours / demandCovered) * 100).toFixed(2) : "0.00";
    return `
      <div class="breakdown-item">
        <span><strong>${origin.name}</strong> <small>(${productiveHours} h a pedidos · ${share}% participación · ${totalHours} h total)</small></span>
        <strong>${money(subtotal)}</strong>
      </div>
    `;
  }).join("");
}

// Aproximación de Vogel (VAM)
function vogelInitialSolution(supplies, demands, costMatrix) {
  const m = supplies.length;
  const n = demands.length;
  const remS = [...supplies];
  const remD = [...demands];
  const grid = Array.from({ length: m }, () => Array(n).fill(0));

  while (true) {
    const activeRows = [];
    const activeCols = [];
    for (let r = 0; r < m; r++) if (remS[r] > 1e-9) activeRows.push(r);
    for (let c = 0; c < n; c++) if (remD[c] > 1e-9) activeCols.push(c);
    if (!activeRows.length || !activeCols.length) break;

    let bestChoice = null;

    if (activeRows.length === 1 || activeCols.length === 1) {
      bestChoice = { r: activeRows[0], c: activeCols[0] };
    } else {
      let maxPenalty = -1;

      for (const r of activeRows) {
        const sorted = activeCols.map(c => costMatrix[r][c]).sort((a, b) => a - b);
        const penalty = sorted[1] - sorted[0];
        const minCol = activeCols.reduce((bestC, c) =>
          costMatrix[r][c] < costMatrix[r][bestC] ? c : bestC, activeCols[0]);
        if (
          penalty > maxPenalty ||
          (penalty === maxPenalty && bestChoice && costMatrix[r][minCol] < costMatrix[bestChoice.r][bestChoice.c])
        ) {
          maxPenalty = penalty;
          bestChoice = { r, c: minCol };
        }
      }

      for (const c of activeCols) {
        const sorted = activeRows.map(r => costMatrix[r][c]).sort((a, b) => a - b);
        const penalty = sorted[1] - sorted[0];
        const minRow = activeRows.reduce((bestR, r) =>
          costMatrix[r][c] < costMatrix[bestR][c] ? r : bestR, activeRows[0]);
        if (
          penalty > maxPenalty ||
          (penalty === maxPenalty && bestChoice && costMatrix[minRow][c] < costMatrix[bestChoice.r][bestChoice.c])
        ) {
          maxPenalty = penalty;
          bestChoice = { r: minRow, c };
        }
      }
    }

    const amount = Math.min(remS[bestChoice.r], remD[bestChoice.c]);
    grid[bestChoice.r][bestChoice.c] = amount;
    remS[bestChoice.r] -= amount;
    remD[bestChoice.c] -= amount;
  }

  return grid;
}

// Optimización por ciclos (Stepping-Stone / MODI)
function optimizeTransportGrid(supplies, demands, costMatrix) {
  const m = supplies.length;
  const n = demands.length;
  let grid = vogelInitialSolution(supplies, demands, costMatrix);
  const eps = 1e-6;

  for (let iter = 0; iter < 100; iter++) {
    const u = Array(m).fill(null);
    const v = Array(n).fill(null);
    u[0] = 0;

    let changed = true;
    while (changed) {
      changed = false;
      for (let r = 0; r < m; r++) {
        for (let c = 0; c < n; c++) {
          if (grid[r][c] > eps) {
            if (u[r] !== null && v[c] === null) {
              v[c] = costMatrix[r][c] - u[r];
              changed = true;
            } else if (u[r] === null && v[c] !== null) {
              u[r] = costMatrix[r][c] - v[c];
              changed = true;
            }
          }
        }
      }
    }

    let bestEntering = null;
    let mostNegative = -1e-6;
    for (let r = 0; r < m; r++) {
      if (u[r] === null) continue;
      for (let c = 0; c < n; c++) {
        if (v[c] === null || grid[r][c] > eps) continue;
        const reducedCost = costMatrix[r][c] - (u[r] + v[c]);
        if (reducedCost < mostNegative) {
          mostNegative = reducedCost;
          bestEntering = { r, c };
        }
      }
    }

    if (!bestEntering) break;

    const basis = [];
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < n; c++) {
        if (grid[r][c] > eps || (r === bestEntering.r && c === bestEntering.c)) {
          basis.push({ r, c });
        }
      }
    }

    function findCycle(path, expectRowMove) {
      const curr = path[path.length - 1];
      if (path.length >= 4 && path.length % 2 === 0) {
        const start = path[0];
        if (expectRowMove && curr.c === start.c) return path;
        if (!expectRowMove && curr.r === start.r) return path;
      }
      for (const cell of basis) {
        if (path.some(p => p.r === cell.r && p.c === cell.c)) continue;
        if (expectRowMove && cell.r === curr.r) {
          const found = findCycle([...path, cell], false);
          if (found) return found;
        } else if (!expectRowMove && cell.c === curr.c) {
          const found = findCycle([...path, cell], true);
          if (found) return found;
        }
      }
      return null;
    }

    const cycle = findCycle([bestEntering], true);
    if (!cycle) break;

    let theta = Infinity;
    for (let i = 1; i < cycle.length; i += 2) {
      const cell = cycle[i];
      if (grid[cell.r][cell.c] < theta) theta = grid[cell.r][cell.c];
    }

    if (!isFinite(theta) || theta <= eps) break;

    for (let i = 0; i < cycle.length; i++) {
      const cell = cycle[i];
      grid[cell.r][cell.c] += (i % 2 === 0 ? theta : -theta);
      if (Math.abs(grid[cell.r][cell.c]) < eps) grid[cell.r][cell.c] = 0;
    }
  }

  return grid;
}

function solveTransport() {
  autoBalanceDummy();
  const supplies = origins.map(o => o.supply);
  const demands = destinations.map(d => d.demand);
  allocation = optimizeTransportGrid(supplies, demands, costs);

  renderMatrix();
  const resultSummary = updateResults();
  record(
    "Optimización",
    `Costo óptimo: ${money(resultSummary.totalCost)} · Demanda cubierta: ${resultSummary.demandCovered} h · Ociosa: ${resultSummary.idle} h`
  );
  showToast("Modelo optimizado correctamente");
}

function updateSensitivity(currentTotalCost = null) {
  const slider = document.getElementById("sensitivity-range");
  if (!slider) return;

  const cents = Number(slider.value);
  costs[2][2] = cents / 100;
  document.getElementById("sensitivity-value").textContent = `${money(cents / 100)}/h`;

  const scenarioCost = computeTotalCost(costs, allocation);
  document.getElementById("scenario-cost").textContent = money(scenarioCost);

  const referenceCost = currentTotalCost !== null ? currentTotalCost : 262.5;
  const difference = scenarioCost - 262.5;
  document.getElementById("scenario-change").textContent = Math.abs(difference) < 1e-6
    ? "Igual al escenario ilustrativo base ($262.50)"
    : `${difference > 0 ? "+" : ""}${money(difference)} vs. base ($262.50)`;

  const supplies = origins.map(o => o.supply);
  const demands = destinations.map(d => d.demand);
  const optimalGrid = optimizeTransportGrid(supplies, demands, costs);
  const optimalCost = computeTotalCost(costs, optimalGrid);
  const savings = Math.max(0, scenarioCost - optimalCost);

  document.getElementById("scenario-optimal-cost").textContent = money(optimalCost);
  document.getElementById("scenario-optimal-savings").textContent = savings > 1e-6
    ? `Ahorro potencial si se reasigna: ${money(savings)}`
    : "La asignación actual ya es óptima para esta tarifa";
}

function resetBase() {
  origins = clone(baseOrigins);
  destinations = clone(baseDestinations);
  costs = clone(baseCosts);
  allocation = clone(baseAllocation);
  document.getElementById("sensitivity-range").value = 250;
  renderMatrix();
  updateResults();
  record("Restablecimiento", "Escenario ilustrativo base restaurado ($262.50)");
  showToast("Escenario base restaurado");
}

function exportCsv() {
  const rows = [
    ["MAQUISTEEL - METODO DE TRANSPORTE"],
    [],
    ["Origen", "Oferta (h)", "Pedido A (h)", "Pedido B (h)", "Pedido C (h)", "No asignada (h)", "Costo subtotal ($)"]
  ];

  origins.forEach((origin, r) => {
    let subtotal = 0;
    allocation[r].forEach((value, c) => subtotal += value * costs[r][c]);
    rows.push([origin.name, origin.supply, ...allocation[r], subtotal.toFixed(2)]);
  });

  const csv = rows.map(row => row.map(v => `"${v ?? ""}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "MAQUISTEEL-metodo-transporte.csv";
  link.click();
  URL.revokeObjectURL(url);
  record("Exportación", "Descarga de matriz y resultados en CSV");
}

function renderHistory() {
  const body = document.getElementById("history-body");
  if (!body) return;
  body.innerHTML = history.length
    ? history.map(item => `<tr><td>${item.date}</td><td><strong>${item.user}</strong></td><td>${item.action}</td><td>${item.detail}</td></tr>`).join("")
    : `<tr><td colspan="4">Sin movimientos registrados.</td></tr>`;
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2200);
}

// Eventos
document.getElementById("solve-btn").addEventListener("click", solveTransport);
document.getElementById("reset-btn").addEventListener("click", resetBase);
document.getElementById("download-btn").addEventListener("click", exportCsv);
document.getElementById("print-btn").addEventListener("click", () => window.print());

document.getElementById("balance-btn").addEventListener("click", () => {
  autoBalanceDummy();
  renderMatrix();
  updateResults();
  showToast("Columna ficticia balanceada");
});

document.getElementById("edit-params-toggle").addEventListener("change", e => {
  editParamsMode = e.target.checked;
  renderMatrix();
});

document.getElementById("sensitivity-range").addEventListener("input", () => {
  updateSensitivity();
  renderMatrix();
  updateResults();
});

document.getElementById("preset-10-btn").addEventListener("click", () => {
  const slider = document.getElementById("sensitivity-range");
  slider.value = 275;
  updateSensitivity();
  renderMatrix();
  updateResults();
  record("Sensibilidad +10%", "Tarifa Maquila Pedido C ajustada a $2.75/h ($271.25 manteniendo asignación)");
  showToast("Escenario +10% ($2.75/h) aplicado");
});

document.getElementById("clear-history-btn").addEventListener("click", () => {
  history = [];
  try {
    localStorage.setItem(STORAGE.history, JSON.stringify([]));
  } catch (_) {
    // La vista se limpia igualmente aunque el navegador impida el almacenamiento.
  }
  renderHistory();
  showToast("Bitácora limpiada");
});

document.querySelectorAll(".side-nav a").forEach(link => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".side-nav a").forEach(item => item.classList.remove("active"));
    link.classList.add("active");
  });
});

load();