(() => {
  "use strict";

  const API_BASE = "https://j2z3k0qhnw.apps.bot-hosting.cloud";
  const TOKEN_KEY = "oazaPlayerSession";
  const $ = (id) => document.getElementById(id);

  const loginView = $("loginView");
  const playerApp = $("playerApp");
  const connectionState = $("connectionState");
  const loginForm = $("loginForm");
  const loginButton = $("loginButton");
  const loginMessage = $("loginMessage");
  const playerMessage = $("playerMessage");
  const stationSelect = $("stationSelect");

  let refreshTimer = null;
  let busy = false;

  function setMessage(element, message, isError = false) {
    element.textContent = message || "";
    element.classList.toggle("is-error", Boolean(isError));
  }

  function showLogin(message = "") {
    loginView.hidden = false;
    playerApp.hidden = true;
    connectionState.textContent = "Nepřipojeno";
    connectionState.classList.remove("is-online");
    setMessage(loginMessage, message, Boolean(message));
    if (refreshTimer) {
      window.clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  function showPlayer() {
    loginView.hidden = true;
    playerApp.hidden = false;
    connectionState.textContent = "Ověřuji spojení…";
    connectionState.classList.remove("is-online");
    if (!refreshTimer) refreshTimer = window.setInterval(refreshStatus, 6000);
  }

  async function request(path, options = {}, useToken = true) {
    const headers = { "Content-Type": "application/json" };
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (useToken && token) headers.Authorization = "Bearer " + token;

    const response = await fetch(API_BASE + path, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store"
    });

    let data = {};
    try { data = await response.json(); } catch { data = {}; }

    if (!response.ok) {
      if (response.status === 401 && useToken) {
        sessionStorage.removeItem(TOKEN_KEY);
        showLogin("Přihlášení vypršelo. Přihlas se znovu.");
      }
      throw new Error(data.error || "Požadavek se nepodařilo dokončit (" + response.status + ").");
    }
    return data;
  }

  function renderQueue(items) {
    const list = $("queueList");
    list.replaceChildren();
    $("queueCount").textContent = String(items.length);

    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "queue-empty";
      empty.textContent = "Ve frontě zatím nic není.";
      list.append(empty);
      return;
    }

    items.forEach((track) => {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = track.title || "Neznámá skladba";
      item.append(title);
      if (track.author) {
        const author = document.createElement("span");
        author.textContent = track.author;
        item.append(author);
      }
      list.append(item);
    });
  }

  function renderStations(stations) {
    if (!Array.isArray(stations) || !stations.length) return;
    const previous = stationSelect.value;
    stationSelect.replaceChildren();
    stations.forEach((station) => {
      const option = document.createElement("option");
      option.value = station.key;
      option.textContent = station.name;
      stationSelect.append(option);
    });
    if (stations.some((station) => station.key === previous)) stationSelect.value = previous;
  }

  function renderStatus(status) {
    if (!status.botOnline) {
      connectionState.textContent = "Bot je offline";
      connectionState.classList.remove("is-online");
    } else {
      connectionState.textContent = status.playing
        ? (status.paused ? "Pozastaveno" : "Právě hraje")
        : "Bot je online";
      connectionState.classList.add("is-online");
    }

    if (status.configured === false) {
      setMessage(playerMessage, "Webové ovládání zatím není celé nastavené na hostingu bota.", true);
    }

    const current = status.current;
    $("modeLabel").textContent =
      status.mode === "music" ? "YOUTUBE MUSIC" :
      status.mode === "radio" ? "LIVE RADIO" : "PŘEHRÁVAČ PŘIPRAVEN";

    $("currentTitle").textContent = current?.title || "Zatím nic nehraje";
    $("currentAuthor").textContent = current?.author || (
      status.mode === "radio" ? "Živé vysílání" : "Přehraj skladbu nebo vyber rádio."
    );
    $("voiceInfo").textContent = status.voiceChannel
      ? "Discord: " + status.voiceChannel
      : "Zvuk se přehrává v nastaveném hlasovém kanálu Discordu.";

    $("pauseButton").disabled = !status.playing || status.paused;
    $("resumeButton").disabled = !status.paused;
    $("skipButton").disabled = status.mode !== "music";
    $("stopButton").disabled = status.mode === "idle" && !status.current;
    renderQueue(Array.isArray(status.queue) ? status.queue : []);
    renderStations(status.stations);
  }

  async function refreshStatus() {
    if (!sessionStorage.getItem(TOKEN_KEY) || busy) return;
    try {
      const status = await request("/api/control/status");
      renderStatus(status);
    } catch (error) {
      if (sessionStorage.getItem(TOKEN_KEY)) {
        setMessage(playerMessage, error.message, true);
      }
    }
  }

  async function runAction(path, body, successMessage) {
    if (busy) return;
    busy = true;
    setMessage(playerMessage, "Provádím požadavek…");
    try {
      await request(path, { method: "POST", body });
      setMessage(playerMessage, successMessage || "Hotovo.");
    } catch (error) {
      setMessage(playerMessage, error.message, true);
    } finally {
      busy = false;
    }
    await refreshStatus();
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    const password = $("controlPassword").value;
    if (!password) return;

    busy = true;
    loginButton.disabled = true;
    loginButton.textContent = "Přihlašuji…";
    setMessage(loginMessage, "");

    try {
      const result = await request("/api/auth/login", {
        method: "POST",
        body: { password }
      }, false);
      sessionStorage.setItem(TOKEN_KEY, result.token);
      $("controlPassword").value = "";
      setMessage(loginMessage, "");
      showPlayer();
    } catch (error) {
      setMessage(loginMessage, error.message, true);
    } finally {
      busy = false;
      loginButton.disabled = false;
      loginButton.innerHTML = 'Přihlásit se <span>→</span>';
    }
    if (sessionStorage.getItem(TOKEN_KEY)) await refreshStatus();
  });

  $("playForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = $("trackQuery").value.trim();
    if (!query) return;
    await runAction("/api/control/play", { query }, "Skladba byla zařazena do přehrávání.");
    $("trackQuery").value = "";
  });

  $("radioForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    await runAction("/api/control/radio", { station: stationSelect.value }, "Spouštím vybranou rádiovou stanici.");
  });

  $("pauseButton").addEventListener("click", () => runAction("/api/control/pause", {}, "Přehrávání pozastaveno."));
  $("resumeButton").addEventListener("click", () => runAction("/api/control/resume", {}, "Přehrávání pokračuje."));
  $("skipButton").addEventListener("click", () => runAction("/api/control/skip", {}, "Přeskakuji skladbu."));
  $("stopButton").addEventListener("click", () => runAction("/api/control/stop", {}, "Přehrávání zastaveno a fronta vymazána."));

  $("logoutButton").addEventListener("click", async () => {
    try { await request("/api/auth/logout", { method: "POST", body: {} }); } catch {}
    sessionStorage.removeItem(TOKEN_KEY);
    showLogin("Byl(a) jsi odhlášen(a).");
  });

  if (sessionStorage.getItem(TOKEN_KEY)) {
    showPlayer();
    refreshStatus();
  } else {
    showLogin();
  }
})();
