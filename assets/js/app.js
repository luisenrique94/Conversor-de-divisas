(function () {
  "use strict";

  /* ========================================================================
     Configuración y constantes
     ======================================================================== */
  var API_URL = "https://cdn.moneyconvert.net/api/latest.json";
  var FALLBACK_URL = "./assets/data/rates-fallback.json";
  var HISTORY_STORAGE_KEY = "cambioclaro_history_v1";
  var MAX_HISTORY = 10;
  var REQUEST_TIMEOUT_MS = 7000;
  var INPUT_REFRESH_DEBOUNCE_MS = 700;
  var SVG_NS = "http://www.w3.org/2000/svg";

  /* ========================================================================
     Estado de la aplicación
     ======================================================================== */
  var state = {
    rates: {},
    baseCurrency: "USD",
    fromCurrency: "EUR",
    toCurrency: "USD",
    sourceType: "loading", // "api" | "fallback" | "loading" | "error"
    sourceLabel: "cdn.moneyconvert.net",
    lastUpdatedText: "—",
    simulateOffline: false,
    isLoading: false,
    timeframeDays: 30,
    activeController: null,
    inputRefreshTimer: null,
    feedbackTimer: null,
    currenciesPopulated: false,
    history: []
  };

  /* ========================================================================
     Referencias al DOM
     ======================================================================== */
  var dom = {
    headerStatus: document.getElementById("header-status"),
    headerStatusIcon: document.getElementById("header-status-icon"),
    headerStatusText: document.getElementById("header-status-text"),

    form: document.getElementById("converter-form"),
    amountInput: document.getElementById("amount-input"),
    amountError: document.getElementById("amount-error"),
    fromSelect: document.getElementById("from-currency"),
    toSelect: document.getElementById("to-currency"),
    swapButton: document.getElementById("swap-currencies"),
    quickButtons: document.querySelectorAll(".quick-chip"),

    resultBox: document.getElementById("result-box"),
    convertedOutput: document.getElementById("converted-output"),
    convertedCode: document.getElementById("converted-code"),
    directRate: document.getElementById("direct-rate"),
    inverseRate: document.getElementById("inverse-rate"),
    converterLoading: document.getElementById("converter-loading"),

    historyDetails: document.getElementById("history-details"),
    historyCount: document.getElementById("history-count"),
    clearHistoryBtn: document.getElementById("clear-history"),
    historyConfirm: document.getElementById("history-confirm"),
    confirmClearBtn: document.getElementById("confirm-clear-history"),
    cancelClearBtn: document.getElementById("cancel-clear-history"),
    historyFeedback: document.getElementById("history-feedback"),
    historyList: document.getElementById("history-list"),
    historyEmpty: document.getElementById("history-empty"),

    refreshButton: document.getElementById("refresh-rates"),
    refreshIcon: document.querySelector("#refresh-rates .refresh-icon"),
    refreshLabel: document.getElementById("refresh-label"),
    activeOrigin: document.getElementById("active-origin"),
    lastUpdated: document.getElementById("last-updated"),
    sourceFeedback: document.getElementById("source-feedback"),
    simulateCheckbox: document.getElementById("simulate-offline"),

    popularSubtitle: document.getElementById("popular-subtitle"),
    popularList: document.getElementById("popular-rates-list"),

    trendSubtitle: document.getElementById("trend-subtitle"),
    timeframeButtons: document.querySelectorAll(".timeframe-btn"),
    trendMin: document.getElementById("trend-min"),
    trendMax: document.getElementById("trend-max"),
    trendChange: document.getElementById("trend-change"),
    trendChart: document.getElementById("trend-chart"),
    trendStartDate: document.getElementById("trend-start-date"),
    trendEndLabel: document.getElementById("trend-end-label")
  };

  /* ========================================================================
     Utilidades de formato y creación segura de nodos (sin innerHTML)
     ======================================================================== */
  function createEl(tag, className, text) {
    var element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined && text !== null) {
      element.textContent = text;
    }
    return element;
  }

  function createSvgEl(tag, attributes) {
    var element = document.createElementNS(SVG_NS, tag);
    if (attributes) {
      Object.keys(attributes).forEach(function (key) {
        element.setAttribute(key, String(attributes[key]));
      });
    }
    return element;
  }

  function getCurrencyName(code) {
    var catalog = window.CURRENCY_NAMES || {};
    return catalog[code] || code;
  }

  function parseLocalizedAmount(rawValue) {
    var cleaned = String(rawValue || "").trim().replace(/\s+/g, "");
    if (!cleaned) {
      return { valid: false, empty: true, value: 0 };
    }

    var lastComma = cleaned.lastIndexOf(",");
    var lastDot = cleaned.lastIndexOf(".");
    var normalized = cleaned;

    if (lastComma > -1 && lastDot > -1) {
      if (lastComma > lastDot) {
        normalized = cleaned.replace(/\./g, "").replace(",", ".");
      } else {
        normalized = cleaned.replace(/,/g, "");
      }
    } else if (lastComma > -1) {
      normalized = cleaned.replace(",", ".");
    }

    if (!/^-?\d*(\.\d+)?$/.test(normalized)) {
      return { valid: false, empty: false, value: NaN };
    }

    var parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { valid: false, empty: false, value: NaN };
    }

    return { valid: true, empty: false, value: parsed };
  }

  function formatMoney(value) {
    if (!Number.isFinite(value)) {
      return "—";
    }
    var absValue = Math.abs(value);
    var decimals = 2;
    if (absValue > 0 && absValue < 0.01) {
      decimals = 6;
    } else if (absValue > 0 && absValue < 1) {
      decimals = 4;
    }
    return new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(value);
  }

  function formatRate(rate) {
    if (!Number.isFinite(rate) || rate <= 0) {
      return "—";
    }
    if (rate < 0.001) {
      return rate.toFixed(6);
    }
    if (rate < 1) {
      return rate.toFixed(4);
    }
    if (rate >= 1000) {
      return rate.toFixed(2);
    }
    return rate.toFixed(4);
  }

  function formatTimeNow(date) {
    return new Intl.DateTimeFormat("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(date);
  }

  function formatShortTime(date) {
    return new Intl.DateTimeFormat("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  }

  function formatShortDate(date) {
    return new Intl.DateTimeFormat("es-ES", {
      day: "numeric",
      month: "short"
    }).format(date).replace(".", "");
  }

  /* ========================================================================
     Cálculo de tasas cruzadas
     ======================================================================== */
  function getExchangeRate(fromCode, toCode) {
    var fromRate = state.rates[fromCode];
    var toRate = state.rates[toCode];
    if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0) {
      return NaN;
    }
    return toRate / fromRate;
  }

  /* ========================================================================
     Estado visual (cabecera, carga y mensajes de fuente)
     ======================================================================== */
  function setStatusIcon(kind) {
    var icon = dom.headerStatusIcon;
    while (icon.firstChild) {
      icon.removeChild(icon.firstChild);
    }

    if (kind === "live") {
      icon.appendChild(createSvgEl("path", {
        d: "M7 18a4 4 0 0 1-.8-7.92A5.5 5.5 0 0 1 16.9 9a4.5 4.5 0 0 1 1.1 8.86",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));
      icon.appendChild(createSvgEl("path", {
        d: "M9.5 15.5l1.8 1.8 3.7-3.8",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));
    } else if (kind === "fallback") {
      icon.appendChild(createSvgEl("path", {
        d: "M12 4l8 14H4L12 4z",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linejoin": "round"
      }));
      icon.appendChild(createSvgEl("path", {
        d: "M12 10v3.5m0 2.5h.01",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round"
      }));
    } else if (kind === "error") {
      icon.appendChild(createSvgEl("circle", {
        cx: "12",
        cy: "12",
        r: "8.5",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2"
      }));
      icon.appendChild(createSvgEl("path", {
        d: "M9.5 9.5l5 5m0-5l-5 5",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round"
      }));
    } else {
      icon.appendChild(createSvgEl("path", {
        d: "M20 12a8 8 0 1 1-2.34-5.66L20 8.5",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));
    }
  }

  function updateStatusUI() {
    var pill = dom.headerStatus;
    pill.classList.remove(
      "status-pill--live",
      "status-pill--fallback",
      "status-pill--loading",
      "status-pill--error"
    );

    if (state.isLoading) {
      pill.classList.add("status-pill--loading");
      dom.headerStatusText.textContent = "Actualizando tasas...";
      setStatusIcon("loading");
      dom.converterLoading.hidden = false;
      dom.resultBox.classList.add("is-loading");
      dom.refreshButton.disabled = true;
      dom.refreshIcon.classList.add("is-spinning");
      dom.refreshLabel.textContent = "Actualizando";
      return;
    }

    dom.converterLoading.hidden = true;
    dom.resultBox.classList.remove("is-loading");
    dom.refreshButton.disabled = false;
    dom.refreshIcon.classList.remove("is-spinning");
    dom.refreshLabel.textContent = "Actualizar";

    if (state.sourceType === "api") {
      pill.classList.add("status-pill--live");
      dom.headerStatusText.textContent = "Tasas en vivo · API REST";
      setStatusIcon("live");
    } else if (state.sourceType === "fallback") {
      pill.classList.add("status-pill--fallback");
      dom.headerStatusText.textContent = "Respaldo activo · JSON local";
      setStatusIcon("fallback");
    } else {
      pill.classList.add("status-pill--error");
      dom.headerStatusText.textContent = "Sin datos disponibles";
      setStatusIcon("error");
    }

    dom.activeOrigin.textContent = state.sourceLabel;
    dom.lastUpdated.textContent = state.lastUpdatedText;
  }

  function showSourceFeedback(message, level) {
    if (!message) {
      dom.sourceFeedback.hidden = true;
      dom.sourceFeedback.textContent = "";
      return;
    }
    dom.sourceFeedback.className = "source-feedback source-feedback--" + level;
    dom.sourceFeedback.textContent = message;
    dom.sourceFeedback.hidden = false;
  }

  function showHistoryFeedback(message) {
    if (state.feedbackTimer) {
      window.clearTimeout(state.feedbackTimer);
    }
    dom.historyFeedback.textContent = message;
    dom.historyFeedback.hidden = false;
    state.feedbackTimer = window.setTimeout(function () {
      dom.historyFeedback.hidden = true;
      dom.historyFeedback.textContent = "";
    }, 3200);
  }

  /* ========================================================================
     Consumo de API externa con respaldo JSON local
     ======================================================================== */
  async function fetchJsonWithTimeout(url, signal) {
    var timeoutId = null;
    var localController = new AbortController();

    function onParentAbort() {
      localController.abort();
    }

    if (signal) {
      if (signal.aborted) {
        throw new DOMException("Petición cancelada", "AbortError");
      }
      signal.addEventListener("abort", onParentAbort, { once: true });
    }

    timeoutId = window.setTimeout(function () {
      localController.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      var response = await fetch(url, {
        method: "GET",
        cache: "no-store",
        signal: localController.signal
      });
      if (!response.ok) {
        throw new Error("Respuesta HTTP " + response.status);
      }
      var data = await response.json();
      if (!data || typeof data.rates !== "object" || data.rates === null) {
        throw new Error("Formato JSON no válido");
      }
      return data;
    } finally {
      window.clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener("abort", onParentAbort);
      }
    }
  }

  function applyRatesPayload(data, sourceType) {
    state.rates = data.rates;
    state.baseCurrency = data.base || "USD";
    state.sourceType = sourceType;
    state.sourceLabel = sourceType === "api" ? "cdn.moneyconvert.net" : "rates-fallback.json";
    state.lastUpdatedText = formatTimeNow(new Date());

    if (!state.currenciesPopulated) {
      populateCurrencySelects();
      state.currenciesPopulated = true;
    }
  }

  async function refreshRates(options) {
    var config = options || {};
    var shouldRecordHistory = Boolean(config.recordHistory);

    if (state.activeController) {
      state.activeController.abort();
    }
    var controller = new AbortController();
    state.activeController = controller;

    state.isLoading = true;
    updateStatusUI();

    try {
      if (state.simulateOffline) {
        throw new Error("Fallo de red simulado por el usuario");
      }

      var apiData = await fetchJsonWithTimeout(API_URL, controller.signal);
      if (state.activeController !== controller) {
        return;
      }

      applyRatesPayload(apiData, "api");
      showSourceFeedback("", "info");
    } catch (apiError) {
      if (apiError && apiError.name === "AbortError" && state.activeController !== controller) {
        return;
      }

      try {
        var fallbackData = await fetchJsonWithTimeout(FALLBACK_URL, controller.signal);
        if (state.activeController !== controller) {
          return;
        }

        applyRatesPayload(fallbackData, "fallback");
        var reasonText = state.simulateOffline
          ? "Simulación de fallo activa. Se están usando las tasas del archivo local rates-fallback.json."
          : "No fue posible conectar con la API externa. Se cargó automáticamente el respaldo local rates-fallback.json.";
        showSourceFeedback(reasonText, "warning");
      } catch (fallbackError) {
        if (state.activeController !== controller) {
          return;
        }
        state.sourceType = "error";
        state.sourceLabel = "Sin conexión";
        state.lastUpdatedText = formatTimeNow(new Date());

        var protocolHint = window.location.protocol === "file:"
          ? " Abre el proyecto mediante un servidor local (por ejemplo Live Server) para permitir leer rates-fallback.json."
          : " Comprueba tu conexión o verifica que exista assets/data/rates-fallback.json.";
        showSourceFeedback("Error al cargar tanto la API como el respaldo JSON local." + protocolHint, "error");
      }
    } finally {
      if (state.activeController === controller) {
        state.isLoading = false;
        state.activeController = null;
        updateStatusUI();
        renderConversion({ recordHistory: shouldRecordHistory });
        renderPopularRates();
        renderTrendChart();
      }
    }
  }

  /* ========================================================================
     Población de selectores de moneda
     ======================================================================== */
  function buildCurrencyOptions(codes) {
    var featured = window.FEATURED_CURRENCIES || [];
    var featuredSet = new Set(featured);
    var orderedFeatured = featured.filter(function (code) {
      return codes.indexOf(code) !== -1;
    });
    var others = codes
      .filter(function (code) {
        return !featuredSet.has(code);
      })
      .sort();

    return {
      featured: orderedFeatured,
      others: others
    };
  }

  function fillSelect(selectEl, groupedCodes, selectedCode) {
    var fragment = document.createDocumentFragment();

    if (groupedCodes.featured.length > 0) {
      var featuredGroup = document.createElement("optgroup");
      featuredGroup.label = "Principales";
      groupedCodes.featured.forEach(function (code) {
        var opt = document.createElement("option");
        opt.value = code;
        opt.textContent = code + " — " + getCurrencyName(code);
        featuredGroup.appendChild(opt);
      });
      fragment.appendChild(featuredGroup);
    }

    if (groupedCodes.others.length > 0) {
      var othersGroup = document.createElement("optgroup");
      othersGroup.label = "Todas las divisas";
      groupedCodes.others.forEach(function (code) {
        var opt = document.createElement("option");
        opt.value = code;
        opt.textContent = code + " — " + getCurrencyName(code);
        othersGroup.appendChild(opt);
      });
      fragment.appendChild(othersGroup);
    }

    selectEl.replaceChildren(fragment);
    if (selectedCode && state.rates[selectedCode]) {
      selectEl.value = selectedCode;
    }
  }

  function populateCurrencySelects() {
    var codes = Object.keys(state.rates).filter(function (code) {
      return Number.isFinite(state.rates[code]) && state.rates[code] > 0;
    });
    var grouped = buildCurrencyOptions(codes);

    if (!state.rates[state.fromCurrency]) {
      state.fromCurrency = codes[0] || "USD";
    }
    if (!state.rates[state.toCurrency]) {
      state.toCurrency = codes[1] || codes[0] || "USD";
    }

    fillSelect(dom.fromSelect, grouped, state.fromCurrency);
    fillSelect(dom.toSelect, grouped, state.toCurrency);
  }

  /* ========================================================================
     Conversión en tiempo real e importes rápidos
     ======================================================================== */
  function syncQuickChips(amountValue) {
    dom.quickButtons.forEach(function (button) {
      var chipValue = Number(button.getAttribute("data-amount"));
      if (Number.isFinite(amountValue) && chipValue === amountValue) {
        button.classList.add("is-active");
      } else {
        button.classList.remove("is-active");
      }
    });
  }

  function renderConversion(options) {
    var config = options || {};
    var parsed = parseLocalizedAmount(dom.amountInput.value);

    dom.convertedCode.textContent = state.toCurrency;

    if (!parsed.valid) {
      if (parsed.empty) {
        dom.amountInput.classList.remove("is-invalid");
        dom.amountError.hidden = true;
        dom.amountError.textContent = "";
      } else {
        dom.amountInput.classList.add("is-invalid");
        dom.amountError.textContent = "Introduce un número positivo válido (por ejemplo: 100 o 125,50).";
        dom.amountError.hidden = false;
      }
      dom.convertedOutput.textContent = "0.00";
      syncQuickChips(NaN);
      return;
    }

    dom.amountInput.classList.remove("is-invalid");
    dom.amountError.hidden = true;
    dom.amountError.textContent = "";
    syncQuickChips(parsed.value);

    var rate = getExchangeRate(state.fromCurrency, state.toCurrency);
    if (!Number.isFinite(rate)) {
      dom.convertedOutput.textContent = "—";
      dom.directRate.textContent = "Tasa no disponible";
      dom.inverseRate.textContent = "—";
      return;
    }

    var converted = parsed.value * rate;
    var inverse = 1 / rate;

    dom.convertedOutput.textContent = formatMoney(converted);
    dom.directRate.textContent = "1 " + state.fromCurrency + " = " + formatRate(rate) + " " + state.toCurrency;
    dom.inverseRate.textContent = "1 " + state.toCurrency + " = " + formatRate(inverse) + " " + state.fromCurrency;

    if (config.recordHistory && parsed.value > 0 && state.sourceType !== "error") {
      addHistoryEntry({
        amount: parsed.value,
        from: state.fromCurrency,
        to: state.toCurrency,
        result: converted,
        rate: rate,
        source: state.sourceType === "api" ? "api" : "fallback",
        time: formatShortTime(new Date())
      });
    }
  }

  function scheduleInputRefreshAndSave() {
    if (state.inputRefreshTimer) {
      window.clearTimeout(state.inputRefreshTimer);
    }
    state.inputRefreshTimer = window.setTimeout(function () {
      var parsed = parseLocalizedAmount(dom.amountInput.value);
      if (parsed.valid && parsed.value > 0) {
        refreshRates({ recordHistory: true });
      }
    }, INPUT_REFRESH_DEBOUNCE_MS);
  }

  /* ========================================================================
     Historial en localStorage (máximo 10 registros, plegable)
     ======================================================================== */
  function loadHistory() {
    try {
      var raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) {
        state.history = [];
        return;
      }
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.history = parsed.slice(0, MAX_HISTORY);
      }
    } catch (error) {
      state.history = [];
    }
  }

  function saveHistory() {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(state.history));
    } catch (error) {
      // Si el navegador bloquea localStorage, mantenemos el historial en memoria
    }
  }

  function addHistoryEntry(entry) {
    var top = state.history[0];
    if (
      top &&
      top.from === entry.from &&
      top.to === entry.to &&
      Math.abs(top.amount - entry.amount) < 1e-9 &&
      top.source === entry.source
    ) {
      top.result = entry.result;
      top.rate = entry.rate;
      top.time = entry.time;
    } else {
      state.history.unshift(entry);
      if (state.history.length > MAX_HISTORY) {
        state.history = state.history.slice(0, MAX_HISTORY);
      }
    }
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    var count = state.history.length;
    dom.historyCount.textContent = count + "/" + MAX_HISTORY;

    if (count === 0) {
      dom.historyList.replaceChildren();
      dom.historyEmpty.hidden = false;
      dom.clearHistoryBtn.disabled = true;
      dom.historyConfirm.hidden = true;
      return;
    }

    dom.historyEmpty.hidden = true;
    dom.clearHistoryBtn.disabled = false;

    var fragment = document.createDocumentFragment();
    state.history.forEach(function (entry) {
      var li = document.createElement("li");
      var btn = createEl("button", "history-item-btn");
      btn.type = "button";
      btn.setAttribute(
        "aria-label",
        "Reutilizar conversión de " + formatMoney(entry.amount) + " " + entry.from + " a " + entry.to
      );

      var convText = formatMoney(entry.amount) + " " + entry.from + " → " + formatMoney(entry.result) + " " + entry.to;
      var convSpan = createEl("span", "history-conversion", convText);

      var metaSpan = createEl("span", "history-meta");
      var rateTimeSpan = createEl("span", "history-rate-time", "1:" + formatRate(entry.rate) + " · " + entry.time);
      var isApi = entry.source === "api";
      var badgeSpan = createEl(
        "span",
        "history-badge " + (isApi ? "history-badge--api" : "history-badge--local"),
        isApi ? "API REST" : "JSON local"
      );

      metaSpan.appendChild(rateTimeSpan);
      metaSpan.appendChild(badgeSpan);
      btn.appendChild(convSpan);
      btn.appendChild(metaSpan);

      btn.addEventListener("click", function (event) {
        event.preventDefault();
        dom.amountInput.value = String(entry.amount);
        if (state.rates[entry.from]) {
          state.fromCurrency = entry.from;
          dom.fromSelect.value = entry.from;
        }
        if (state.rates[entry.to]) {
          state.toCurrency = entry.to;
          dom.toSelect.value = entry.to;
        }
        renderConversion({ recordHistory: false });
        renderPopularRates();
        renderTrendChart();
        refreshRates({ recordHistory: false });
      });

      li.appendChild(btn);
      fragment.appendChild(li);
    });

    dom.historyList.replaceChildren(fragment);
  }

  /* ========================================================================
     Tasas populares dinámicas
     ======================================================================== */
  function renderPopularRates() {
    var origin = state.fromCurrency;
    dom.popularSubtitle.textContent = "Equivalencia directa para 1 " + origin;

    var candidates = (window.POPULAR_TARGET_CURRENCIES || ["USD", "GBP", "MXN", "JPY"]).filter(function (code) {
      return code !== origin && Number.isFinite(state.rates[code]);
    }).slice(0, 4);

    var fragment = document.createDocumentFragment();
    candidates.forEach(function (targetCode) {
      var rate = getExchangeRate(origin, targetCode);
      if (!Number.isFinite(rate)) {
        return;
      }

      var cardBtn = createEl("button", "popular-item");
      cardBtn.type = "button";
      cardBtn.setAttribute("aria-label", "Convertir de " + origin + " a " + targetCode);

      var info = createEl("span", "popular-item-info");
      info.appendChild(createEl("span", "popular-pair", origin + " → " + targetCode));
      info.appendChild(createEl("span", "popular-name", getCurrencyName(targetCode)));

      var valueSpan = createEl("span", "popular-value", formatRate(rate));

      cardBtn.appendChild(info);
      cardBtn.appendChild(valueSpan);

      cardBtn.addEventListener("click", function (event) {
        event.preventDefault();
        state.toCurrency = targetCode;
        dom.toSelect.value = targetCode;
        renderConversion({ recordHistory: false });
        renderTrendChart();
        refreshRates({ recordHistory: true });
      });

      fragment.appendChild(cardBtn);
    });

    dom.popularList.replaceChildren(fragment);
  }

  /* ========================================================================
     Gráfico SVG nativo de evolución referencial
     ======================================================================== */
  function generateReferenceSeries(currentRate, fromCode, toCode, days) {
    var seedText = fromCode + "-" + toCode + "-" + days;
    var seed = 0;
    for (var i = 0; i < seedText.length; i += 1) {
      seed = (seed * 31 + seedText.charCodeAt(i)) % 100000;
    }

    var points = [];
    var totalPoints = days === 7 ? 14 : days === 30 ? 22 : 28;
    var amplitude = days === 7 ? 0.011 : days === 30 ? 0.021 : 0.036;
    var phaseA = (seed % 360) * (Math.PI / 180);
    var phaseB = ((seed * 7) % 360) * (Math.PI / 180);

    for (var j = 0; j < totalPoints; j += 1) {
      var t = j / (totalPoints - 1);
      var wave = Math.sin(t * Math.PI * 2.8 + phaseA) * 0.65 + Math.cos(t * Math.PI * 5.2 + phaseB) * 0.35;
      var value = currentRate * (1 + wave * amplitude);
      points.push(value);
    }

    // Anclar el último valor exactamente a la tasa real vigente
    points[points.length - 1] = currentRate;
    return points;
  }

  function buildSmoothPath(coords) {
    if (coords.length < 2) {
      return "";
    }
    var path = "M " + coords[0].x.toFixed(2) + " " + coords[0].y.toFixed(2);
    for (var i = 0; i < coords.length - 1; i += 1) {
      var p0 = coords[i === 0 ? i : i - 1];
      var p1 = coords[i];
      var p2 = coords[i + 1];
      var p3 = coords[i + 2 < coords.length ? i + 2 : i + 1];

      var cp1x = p1.x + (p2.x - p0.x) / 6;
      var cp1y = p1.y + (p2.y - p0.y) / 6;
      var cp2x = p2.x - (p3.x - p1.x) / 6;
      var cp2y = p2.y - (p3.y - p1.y) / 6;

      path += " C " + cp1x.toFixed(2) + " " + cp1y.toFixed(2) + ", " +
              cp2x.toFixed(2) + " " + cp2y.toFixed(2) + ", " +
              p2.x.toFixed(2) + " " + p2.y.toFixed(2);
    }
    return path;
  }

  function renderTrendChart() {
    var rate = getExchangeRate(state.fromCurrency, state.toCurrency);
    dom.trendSubtitle.textContent = "Tendencia 1 " + state.fromCurrency + " → " + state.toCurrency;

    var svg = dom.trendChart;
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    if (!Number.isFinite(rate) || rate <= 0) {
      dom.trendMin.textContent = "—";
      dom.trendMax.textContent = "—";
      dom.trendChange.textContent = "—";
      dom.trendChange.className = "trend-stat-badge trend-stat-badge--flat";
      dom.trendStartDate.textContent = "—";
      dom.trendEndLabel.textContent = "—";
      return;
    }

    var values = generateReferenceSeries(rate, state.fromCurrency, state.toCurrency, state.timeframeDays);
    var minVal = Math.min.apply(null, values);
    var maxVal = Math.max.apply(null, values);
    var firstVal = values[0];
    var pctChange = firstVal > 0 ? ((rate - firstVal) / firstVal) * 100 : 0;

    dom.trendMin.textContent = formatRate(minVal);
    dom.trendMax.textContent = formatRate(maxVal);

    var sign = pctChange > 0.005 ? "+" : "";
    dom.trendChange.textContent = sign + pctChange.toFixed(2) + "%";
    if (pctChange > 0.005) {
      dom.trendChange.className = "trend-stat-badge trend-stat-badge--up";
    } else if (pctChange < -0.005) {
      dom.trendChange.className = "trend-stat-badge trend-stat-badge--down";
    } else {
      dom.trendChange.className = "trend-stat-badge trend-stat-badge--flat";
    }

    var now = new Date();
    var startDate = new Date(now.getTime() - state.timeframeDays * 86400000);
    dom.trendStartDate.textContent = formatShortDate(startDate);
    dom.trendEndLabel.textContent = formatShortDate(now) + " · " + formatRate(rate);

    var width = 360;
    var height = 150;
    var padX = 12;
    var padTop = 14;
    var padBottom = 16;
    var plotW = width - padX * 2;
    var plotH = height - padTop - padBottom;
    var span = maxVal - minVal;
    if (span === 0) {
      span = rate * 0.02 || 1;
    }

    var defs = createSvgEl("defs");
    var gradient = createSvgEl("linearGradient", {
      id: "trend-area-gradient",
      x1: "0%",
      y1: "0%",
      x2: "0%",
      y2: "100%"
    });
    gradient.appendChild(createSvgEl("stop", {
      offset: "0%",
      "stop-color": "#0d43cb",
      "stop-opacity": "0.22"
    }));
    gradient.appendChild(createSvgEl("stop", {
      offset: "100%",
      "stop-color": "#0d43cb",
      "stop-opacity": "0.02"
    }));
    defs.appendChild(gradient);
    svg.appendChild(defs);

    // Líneas guía horizontales
    [0.2, 0.5, 0.8].forEach(function (ratio) {
      var y = padTop + plotH * ratio;
      svg.appendChild(createSvgEl("line", {
        x1: padX,
        y1: y.toFixed(1),
        x2: width - padX,
        y2: y.toFixed(1),
        stroke: "#dde4f0",
        "stroke-width": "1",
        "stroke-dasharray": "4 4"
      }));
    });

    var coords = values.map(function (val, idx) {
      var x = padX + (idx / (values.length - 1)) * plotW;
      var normalized = (val - minVal) / span;
      var y = padTop + (1 - normalized) * plotH;
      return { x: x, y: y };
    });

    var linePath = buildSmoothPath(coords);
    var lastCoord = coords[coords.length - 1];
    var baseY = padTop + plotH;
    var areaPath = linePath +
      " L " + lastCoord.x.toFixed(2) + " " + baseY.toFixed(2) +
      " L " + coords[0].x.toFixed(2) + " " + baseY.toFixed(2) + " Z";

    svg.appendChild(createSvgEl("path", {
      d: areaPath,
      fill: "url(#trend-area-gradient)"
    }));

    svg.appendChild(createSvgEl("path", {
      d: linePath,
      fill: "none",
      stroke: "#0d43cb",
      "stroke-width": "2.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    }));

    // Marcador del punto actual
    svg.appendChild(createSvgEl("circle", {
      cx: lastCoord.x.toFixed(2),
      cy: lastCoord.y.toFixed(2),
      r: "6.5",
      fill: "#0d43cb",
      "fill-opacity": "0.18"
    }));
    svg.appendChild(createSvgEl("circle", {
      cx: lastCoord.x.toFixed(2),
      cy: lastCoord.y.toFixed(2),
      r: "3.8",
      fill: "#0d43cb",
      stroke: "#ffffff",
      "stroke-width": "1.6"
    }));
  }

  /* ========================================================================
     Eventos
     ======================================================================== */
  function bindEvents() {
    dom.form.addEventListener("submit", function (event) {
      event.preventDefault();
      refreshRates({ recordHistory: true });
    });

    dom.amountInput.addEventListener("input", function () {
      renderConversion({ recordHistory: false });
      scheduleInputRefreshAndSave();
    });

    dom.fromSelect.addEventListener("change", function () {
      state.fromCurrency = dom.fromSelect.value;
      renderConversion({ recordHistory: false });
      renderPopularRates();
      renderTrendChart();
      refreshRates({ recordHistory: true });
    });

    dom.toSelect.addEventListener("change", function () {
      state.toCurrency = dom.toSelect.value;
      renderConversion({ recordHistory: false });
      renderTrendChart();
      refreshRates({ recordHistory: true });
    });

    dom.swapButton.addEventListener("click", function (event) {
      event.preventDefault();
      var previousFrom = state.fromCurrency;
      state.fromCurrency = state.toCurrency;
      state.toCurrency = previousFrom;
      dom.fromSelect.value = state.fromCurrency;
      dom.toSelect.value = state.toCurrency;
      renderConversion({ recordHistory: false });
      renderPopularRates();
      renderTrendChart();
      refreshRates({ recordHistory: true });
    });

    dom.quickButtons.forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        var preset = button.getAttribute("data-amount");
        dom.amountInput.value = preset;
        renderConversion({ recordHistory: false });
        refreshRates({ recordHistory: true });
      });
    });

    dom.refreshButton.addEventListener("click", function (event) {
      event.preventDefault();
      refreshRates({ recordHistory: true });
    });

    dom.simulateCheckbox.addEventListener("change", function () {
      state.simulateOffline = dom.simulateCheckbox.checked;
      refreshRates({ recordHistory: false });
    });

    dom.timeframeButtons.forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        var days = Number(button.getAttribute("data-days"));
        if (!Number.isFinite(days)) {
          return;
        }
        state.timeframeDays = days;
        dom.timeframeButtons.forEach(function (btn) {
          btn.classList.toggle("is-active", btn === button);
        });
        renderTrendChart();
      });
    });

    dom.clearHistoryBtn.addEventListener("click", function (event) {
      event.preventDefault();
      if (state.history.length === 0) {
        return;
      }
      dom.historyConfirm.hidden = false;
    });

    dom.cancelClearBtn.addEventListener("click", function (event) {
      event.preventDefault();
      dom.historyConfirm.hidden = true;
    });

    dom.confirmClearBtn.addEventListener("click", function (event) {
      event.preventDefault();
      state.history = [];
      saveHistory();
      dom.historyConfirm.hidden = true;
      renderHistory();
      showHistoryFeedback("El historial de conversiones se ha limpiado correctamente.");
    });
  }

  /* ========================================================================
     Inicialización
     ======================================================================== */
  function init() {
    loadHistory();
    renderHistory();
    bindEvents();
    refreshRates({ recordHistory: true });
  }

  init();
})();
