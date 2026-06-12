// ==========================================================================
// Chemistry Equilibrium Engine & Simulator Logic
// ==========================================================================

// --- Reaction System Specifications ---
const REACTIONS = {
    ammonia: {
        formula: "N₂ + 3H₂ ⇌ 2NH₃",
        reactantsText: "N₂ + 3H₂",
        productsText: "2NH₃",
        deltaH: -92.4, // Exothermic (kJ/mol)
        components: [
            { name: "N₂", color: "#a855f7", isReactant: true, coeff: 1, baseConc: 1.0 },
            { name: "H₂", color: "#6366f1", isReactant: true, coeff: 3, baseConc: 1.5 },
            { name: "NH₃", color: "#10b981", isReactant: false, coeff: 2, baseConc: 1.0 }
        ],
        // Calculation helper: Q = [NH3]^2 / ([N2] * [H2]^3)
        calcQ: (concs) => {
            return Math.pow(concs["NH₃"], 2) / (concs["N₂"] * Math.pow(concs["H₂"], 3));
        },
        // Analytical target equilibrium calculation
        adjustEquilibrium: (concs, K, activeVar, targetVolume) => {
            // Find equilibrium by resolving concentrations to match K using a simplified iterative solver
            let tempConcs = { ...concs };
            for (let i = 0; i < 50; i++) {
                let Q = Math.pow(tempConcs["NH₃"], 2) / (tempConcs["N₂"] * Math.pow(tempConcs["H₂"], 3));
                let diff = K - Q;
                if (Math.abs(diff) < 1e-5) break;

                // Step towards equilibrium
                let step = diff * 0.02;
                // Clamp step to prevent negative concentrations
                step = Math.max(-tempConcs["NH₃"] / 2, Math.min(step, tempConcs["N₂"] / 3));

                tempConcs["N₂"] -= step;
                tempConcs["H₂"] -= 3 * step;
                tempConcs["NH₃"] += 2 * step;
            }
            return tempConcs;
        }
    },
    nitrogen: {
        formula: "2NO₂ ⇌ N₂O₄",
        reactantsText: "2NO₂ (적갈색)",
        productsText: "N₂O₄ (무색)",
        deltaH: -57.2, // Exothermic
        components: [
            { name: "NO₂", color: "#f97316", isReactant: true, coeff: 2, baseConc: 1.2 },
            { name: "N₂O₄", color: "#38bdf8", isReactant: false, coeff: 1, baseConc: 0.8 }
        ],
        // Q = [N2O4] / [NO2]^2
        calcQ: (concs) => {
            return concs["N₂O₄"] / Math.pow(concs["NO₂"], 2);
        },
        adjustEquilibrium: (concs, K, activeVar, targetVolume) => {
            let tempConcs = { ...concs };
            for (let i = 0; i < 50; i++) {
                let Q = tempConcs["N₂O₄"] / Math.pow(tempConcs["NO₂"], 2);
                let diff = K - Q;
                if (Math.abs(diff) < 1e-5) break;

                let step = diff * 0.05;
                step = Math.max(-tempConcs["N₂O₄"], Math.min(step, tempConcs["NO₂"] / 2));

                tempConcs["NO₂"] -= 2 * step;
                tempConcs["N₂O₄"] += step;
            }
            return tempConcs;
        }
    },
    carbonic: {
        formula: "CO₂ + H₂O ⇌ H⁺ + HCO₃⁻",
        reactantsText: "CO₂ + H₂O",
        productsText: "H⁺ + HCO₃⁻",
        deltaH: -20.0, // Exothermic (simplified ionization)
        components: [
            { name: "CO₂", color: "#fb7185", isReactant: true, coeff: 1, baseConc: 1.0 },
            { name: "H⁺", color: "#f43f5e", isReactant: false, coeff: 1, baseConc: 0.5 },
            { name: "HCO₃⁻", color: "#06b6d4", isReactant: false, coeff: 1, baseConc: 0.5 }
        ],
        // H2O is pure liquid, excluded. Q = [H+] * [HCO3-] / [CO2]
        calcQ: (concs) => {
            return (concs["H⁺"] * concs["HCO₃⁻"]) / concs["CO₂"];
        },
        adjustEquilibrium: (concs, K, activeVar, targetVolume) => {
            let tempConcs = { ...concs };
            for (let i = 0; i < 50; i++) {
                let Q = (tempConcs["H⁺"] * tempConcs["HCO₃⁻"]) / tempConcs["CO₂"];
                let diff = K - Q;
                if (Math.abs(diff) < 1e-5) break;

                let step = diff * 0.05;
                step = Math.max(-tempConcs["H⁺"], Math.min(step, tempConcs["CO₂"]));

                tempConcs["CO₂"] -= step;
                tempConcs["H⁺"] += step;
                tempConcs["HCO₃⁻"] += step;
            }
            return tempConcs;
        }
    }
};

// --- App State Configuration ---
let state = {
    currentReaction: "ammonia",
    activeVariable: "concentration", // concentration, pressure, temperature
    
    // Physical Parameters
    temperature: 298, // Kelvin
    volume: 1.0,      // Liters (affects Pressure)
    
    // Dynamic Chemical States
    currentConcs: {}, // Real-time updated values
    targetConcs: {},  // Destination values to match equilibrium
    
    baseK: 1.0,       // K value at 298K
    currentK: 1.0,    // K value at current temperature
    currentQ: 1.0,
    
    // Kinetic Speeds
    vf: 1.0, // Forward rate
    vr: 1.0, // Reverse rate
    
    // Plot Historial Records for Chart
    history: []
};

// Time constraints
const SIM_SPEED = 0.05; // speed parameter for kinetic updates
const MAX_HISTORY_POINTS = 300;

// --- DOM References ---
const reactionButtons = document.querySelectorAll('.btn-reaction');
const tabButtons = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.control-tab-content');

const displayReactants = document.getElementById('display-reactants');
const displayProducts = document.getElementById('display-products');

const arrowFHead = document.getElementById('arrow-f-head');
const arrowFShaft = document.getElementById('arrow-f-shaft');
const arrowRHead = document.getElementById('arrow-r-head');
const arrowRShaft = document.getElementById('arrow-r-shaft');

const arrowFRow = document.querySelector('.forward-row');
const arrowRRow = document.querySelector('.reverse-row');

const gaugeVf = document.getElementById('gauge-vf');
const gaugeVr = document.getElementById('gauge-vr');

const infoK = document.getElementById('info-k');
const infoQ = document.getElementById('info-q');
const stateText = document.getElementById('state-text');

const concentrationButtons = document.getElementById('concentration-buttons');
const sliderVolume = document.getElementById('slider-volume');
const valVolume = document.getElementById('val-volume');
const sliderTemp = document.getElementById('slider-temp');
const valTemp = document.getElementById('val-temp');

const canvas = document.getElementById('equilibrium-chart');
const ctx = canvas.getContext('2d');

// --- Initialization ---
function init() {
    setupEventListeners();
    resetSystem();
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    
    // Animation Loop
    requestAnimationFrame(updateLoop);
}

function resizeCanvas() {
    const rect = canvas.parentNode.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
}

// --- System Resets & Configurations ---
function resetSystem() {
    const rxn = REACTIONS[state.currentReaction];
    
    // 1. Reset standard constants
    state.temperature = 298;
    state.volume = 1.0;
    
    // Update Slider inputs to initial states
    sliderVolume.value = 1.0;
    valVolume.innerText = `1.00 L (1.0x 압력)`;
    sliderTemp.value = 298;
    valTemp.innerText = `298 K (25 °C)`;
    
    // 2. Base Concentration
    state.currentConcs = {};
    rxn.components.forEach(c => {
        state.currentConcs[c.name] = c.baseConc;
    });
    
    // 3. Compute base K based on initial concs
    state.baseK = rxn.calcQ(state.currentConcs);
    state.currentK = state.baseK;
    state.targetConcs = { ...state.currentConcs };
    state.currentQ = state.baseK;
    
    state.vf = 1.0;
    state.vr = 1.0;
    
    // 4. Initialize History
    state.history = [];
    for(let i = 0; i < 150; i++) {
        recordHistory(i / 150 * 0.5); // Fill with baseline history
    }
    
    // 5. Update UI Controls & Text labels
    displayReactants.innerText = rxn.reactantsText;
    displayProducts.innerText = rxn.productsText;
    
    buildConcentrationUI();
    updateUIElements();
}

function buildConcentrationUI() {
    const rxn = REACTIONS[state.currentReaction];
    concentrationButtons.innerHTML = '';
    
    rxn.components.forEach(c => {
        const btn = document.createElement('button');
        btn.className = 'btn-inject';
        btn.innerText = `${c.name} 추가 (+0.8 M)`;
        btn.addEventListener('click', () => injectChemical(c.name, 0.8));
        concentrationButtons.appendChild(btn);
    });
}

// --- Action Listeners ---
function setupEventListeners() {
    // Reaction selector
    reactionButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            reactionButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.currentReaction = btn.dataset.reaction;
            resetSystem();
        });
    });

    // Control tabs
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            
            btn.classList.add('active');
            const targetContent = document.getElementById(`ctrl-${btn.dataset.variable}`);
            if (targetContent) targetContent.classList.add('active');
            
            state.activeVariable = btn.dataset.variable;
            
            // Critical design requirement: Reset when switching variables to prevent cross-contamination of variables
            resetSystem();
        });
    });

    // Sliders
    sliderVolume.addEventListener('input', (e) => {
        const vol = parseFloat(e.target.value);
        state.volume = vol;
        // Inverse relationship: Vol decrease = Pressure increase
        const relativePressure = (1.0 / vol).toFixed(1);
        valVolume.innerText = `${vol.toFixed(2)} L (${relativePressure}x 압력)`;
        
        applyPressureChange();
    });

    sliderTemp.addEventListener('input', (e) => {
        const temp = parseInt(e.target.value);
        state.temperature = temp;
        valTemp.innerText = `${temp} K (${(temp - 273.15).toFixed(0)} °C)`;
        
        applyTemperatureChange();
    });
}

// --- Perturbation Calculations (Le Chatelier triggers) ---

// 1. 농도 추가
function injectChemical(name, amount) {
    if (state.activeVariable !== 'concentration') return;
    
    // Add amount
    state.currentConcs[name] += amount;
    
    // Recalculate target equilibrium destination
    recalculateTarget();
}

// 2. 압력 변화 (부피 조절)
function applyPressureChange() {
    if (state.activeVariable !== 'pressure') return;
    
    // Ideal Gas: pressure change scaling factor is 1/vol. Concentration is mol/vol.
    // If volume is changed, all concentrations change instantly: Conc_new = Conc_old * (1.0 / volume)
    const rxn = REACTIONS[state.currentReaction];
    
    // Apply immediate concentration change due to volume change
    rxn.components.forEach(c => {
        state.currentConcs[c.name] = c.baseConc * (1.0 / state.volume);
    });
    
    recalculateTarget();
}

// 3. 온도 변화
function applyTemperatureChange() {
    if (state.activeVariable !== 'temperature') return;
    
    const rxn = REACTIONS[state.currentReaction];
    // Van 't Hoff Equation approximation: K = K_base * exp( -dH/R * (1/T - 1/298) )
    const R = 0.008314; // kJ/(mol*K)
    const dH = rxn.deltaH;
    
    const kScale = Math.exp( -(dH / R) * (1.0 / state.temperature - 1.0 / 298.0) );
    state.currentK = state.baseK * kScale;
    
    // Temperature change does not immediately change current concentrations, 
    // but K changes immediately, triggering shift.
    recalculateTarget();
}

function recalculateTarget() {
    const rxn = REACTIONS[state.currentReaction];
    state.targetConcs = rxn.adjustEquilibrium(state.currentConcs, state.currentK, state.activeVariable, state.volume);
}

// --- History Recording ---
function recordHistory(timeDelta) {
    const rxn = REACTIONS[state.currentReaction];
    const data = {
        time: state.history.length > 0 ? state.history[state.history.length - 1].time + timeDelta : 0,
        K: state.currentK,
        Q: state.currentQ,
        concs: { ...state.currentConcs }
    };
    state.history.push(data);
    if (state.history.length > MAX_HISTORY_POINTS) {
        state.history.shift();
    }
}

// --- Simulation Update Loop (Kinetic Engine) ---
function updateLoop(timestamp) {
    const rxn = REACTIONS[state.currentReaction];
    
    // 1. Calculate Reaction Rates based on current concentrations
    state.currentQ = rxn.calcQ(state.currentConcs);
    
    // Rate of Forward and Reverse reaction modeling
    // vf = k_f * reactants_concs, vr = k_r * products_concs
    // At equilibrium, vf = vr
    let baseRateConst = 0.5;
    if (state.currentReaction === 'ammonia') {
        state.vf = baseRateConst * state.currentConcs["N₂"] * Math.pow(state.currentConcs["H₂"], 3);
        state.vr = (baseRateConst / state.currentK) * Math.pow(state.currentConcs["NH₃"], 2);
    } else if (state.currentReaction === 'nitrogen') {
        state.vf = baseRateConst * Math.pow(state.currentConcs["NO₂"], 2);
        state.vr = (baseRateConst / state.currentK) * state.currentConcs["N₂O₄"];
    } else if (state.currentReaction === 'carbonic') {
        state.vf = baseRateConst * state.currentConcs["CO₂"];
        state.vr = (baseRateConst / state.currentK) * state.currentConcs["H⁺"] * state.currentConcs["HCO₃⁻"];
    }

    // 2. Converge concentrations step-by-step
    // Simulating chemical kinetics: d[C]/dt = rate
    let netRate = state.vf - state.vr;
    
    rxn.components.forEach(c => {
        let directionMultiplier = c.isReactant ? -1 : 1;
        let delta = directionMultiplier * c.coeff * netRate * SIM_SPEED;
        
        // Safety guard: update concentration with clamp
        state.currentConcs[c.name] = Math.max(0.01, state.currentConcs[c.name] + delta);
    });

    // 3. Keep records
    recordHistory(SIM_SPEED);

    // 4. Update dynamic visuals
    updateUIElements();
    drawChart();

    requestAnimationFrame(updateLoop);
}

// --- UI Rendering Adjustments ---
function updateUIElements() {
    // Info display updates
    infoK.innerText = state.currentK.toFixed(3);
    infoQ.innerText = state.currentQ.toFixed(3);

    // Dynamic state verdict card
    const ratio = state.currentQ / state.currentK;
    if (ratio > 1.05) {
        stateText.innerText = "역반응 우세 (Q > K: 평형이 왼쪽으로 이동 중)";
        stateText.className = "state-verdict shift-reverse";
        
        arrowFRow.classList.remove('active');
        arrowRRow.classList.add('active');
    } else if (ratio < 0.95) {
        stateText.innerText = "정반응 우세 (Q < K: 평형이 오른쪽으로 이동 중)";
        stateText.className = "state-verdict shift-forward";
        
        arrowFRow.classList.add('active');
        arrowRRow.classList.remove('active');
    } else {
        stateText.innerText = "동적 평형 상태 도달 (Q ≈ K)";
        stateText.className = "state-verdict";
        
        arrowFRow.classList.remove('active');
        arrowRRow.classList.remove('active');
    }

    // Speed Arrow Visual Representation (Thickness scaling)
    const maxVal = Math.max(state.vf, state.vr, 0.5);
    const scaleF = state.vf / maxVal;
    const scaleR = state.vr / maxVal;

    // Adjust arrow shafts & heads widths
    arrowFShaft.style.height = `${Math.max(2, scaleF * 12)}px`;
    arrowFHead.style.borderTopWidth = `${Math.max(4, scaleF * 10)}px`;
    arrowFHead.style.borderBottomWidth = `${Math.max(4, scaleF * 10)}px`;
    arrowFHead.style.borderLeftWidth = `${Math.max(6, scaleF * 12)}px`;

    arrowRShaft.style.height = `${Math.max(2, scaleR * 12)}px`;
    arrowRHead.style.borderTopWidth = `${Math.max(4, scaleR * 10)}px`;
    arrowRHead.style.borderBottomWidth = `${Math.max(4, scaleR * 10)}px`;
    arrowRHead.style.borderRightWidth = `${Math.max(6, scaleR * 12)}px`;

    // Speed Gauges scaling
    const maxPercentage = 95;
    const vfPercent = Math.min(maxPercentage, Math.max(5, (state.vf / (state.vf + state.vr || 1)) * 100));
    const vrPercent = Math.min(maxPercentage, Math.max(5, (state.vr / (state.vf + state.vr || 1)) * 100));
    
    gaugeVf.style.width = `${vfPercent}%`;
    gaugeVr.style.width = `${vrPercent}%`;
}

// --- Canvas Graph Rendering Engine ---
function drawChart() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (state.history.length < 2) return;

    const padding = { top: 20, right: 80, bottom: 40, left: 50 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;

    // Draw Grid Lines & Background Grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const y = padding.top + (chartH * i / 4);
        ctx.beginPath();
        ctx.moveTo(padding.left, y);
        ctx.lineTo(padding.left + chartW, y);
        ctx.stroke();
    }

    // Determine Min & Max bounds for Scaling Y-axis
    let maxConc = 0.5;
    let maxKQ = 0.5;
    state.history.forEach(pt => {
        Object.values(pt.concs).forEach(v => {
            if (v > maxConc) maxConc = v;
        });
        if (pt.K > maxKQ) maxKQ = pt.K;
        if (pt.Q > maxKQ && pt.Q < 100) maxKQ = pt.Q; // Cap Q outliers from division spikes
    });

    maxConc = Math.max(3.0, maxConc * 1.1);
    maxKQ = Math.max(2.5, maxKQ * 1.1);

    const getX = (idx) => padding.left + (idx / (state.history.length - 1)) * chartW;
    const getYConc = (val) => padding.top + chartH - (val / maxConc) * chartH;
    const getYKQ = (val) => padding.top + chartH - (val / maxKQ) * chartH;

    // 1. Draw Axis Labels & Scales
    ctx.fillStyle = '#9ca3af';
    ctx.font = '10px Outfit';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    
    // Y-Axis Conc Labels
    ctx.fillText(`${maxConc.toFixed(1)} M`, padding.left - 10, padding.top);
    ctx.fillText(`${(maxConc/2).toFixed(1)} M`, padding.left - 10, padding.top + chartH / 2);
    ctx.fillText(`0 M`, padding.left - 10, padding.top + chartH);

    // Y-Axis K/Q Labels (Drawn on the right)
    ctx.textAlign = 'left';
    ctx.fillText(`${maxKQ.toFixed(1)} (K,Q)`, padding.left + chartW + 10, padding.top);
    ctx.fillText(`${(maxKQ/2).toFixed(1)}`, padding.left + chartW + 10, padding.top + chartH / 2);
    ctx.fillText(`0`, padding.left + chartW + 10, padding.top + chartH);

    // Time Label
    ctx.textAlign = 'center';
    ctx.fillText("시간 (시간의 경과 ➔)", padding.left + chartW/2, padding.top + chartH + 25);

    // 2. Draw Concentrations Curves
    const rxn = REACTIONS[state.currentReaction];
    rxn.components.forEach(comp => {
        ctx.beginPath();
        ctx.strokeStyle = comp.color;
        ctx.lineWidth = 2.5;
        
        state.history.forEach((pt, idx) => {
            const x = getX(idx);
            const y = getYConc(pt.concs[comp.name]);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();

        // Draw chemical tag end label
        const lastVal = state.history[state.history.length - 1].concs[comp.name];
        ctx.fillStyle = comp.color;
        ctx.font = 'bold 11px Outfit';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(comp.name, padding.left + chartW + 8, getYConc(lastVal));
    });

    // 3. Draw K (Equilibrium Constant) Curve (Dashed gold)
    ctx.beginPath();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    state.history.forEach((pt, idx) => {
        const x = getX(idx);
        const y = getYKQ(pt.K);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]); // Reset dash

    // 4. Draw Q (Reaction Quotient) Curve (Glowing Pink)
    ctx.beginPath();
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 2;
    state.history.forEach((pt, idx) => {
        const x = getX(idx);
        // Cap Q to canvas boundaries to avoid erratic line jumps
        const val = Math.min(maxKQ * 1.05, pt.Q);
        const y = getYKQ(val);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    });
    ctx.stroke();
    
    // Draw Axis lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, padding.top + chartH);
    ctx.lineTo(padding.left + chartW, padding.top + chartH);
    ctx.stroke();
}

// Start Application on load
window.onload = init;
