(() => {
  "use strict";

  const API_BASE = "https://j2z3k0qhnw.apps.bot-hosting.cloud";
  const TOKEN_KEY = "oazaPlayerSession";
  const USER_KEY = "oazaPlayerUser";
  const $ = (id) => document.getElementById(id);

  const loginView = $("loginView");
  const playerApp = $("playerApp");
  const connectionState = $("connectionState");
  const loginMessage = $("loginMessage");
  const playerMessage = $("playerMessage");
  const stationSelect = $("stationSelect");
  const guildSelect = $("guildSelect");
  const channelSelect = $("channelSelect");

  let refreshTimer = null;
  let busy = false;
  let loadingGuilds = false;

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
    connectionState.textContent = "Načítám servery…";
    connectionState.classList.remove("is-online");
    if (!refreshTimer) refreshTimer = window.setInterval(refreshStatus, 6000);
    showLoggedInUser();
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
        sessionStorage.removeItem(USER_KEY);
        showLogin("Přihlášení vypršelo. Přihlas se znovu přes Discord.");
      }
      throw new Error(data.error || "Požadavek se nepodařilo dokončit (" + response.status + ").");
    }
    return data;
  }

  function getOAuthErrorMessage(code) {
    const messages = {
      cancelled: "Přihlášení přes Discord bylo zrušeno.",
      state: "Ověření přihlášení se nezdařilo. Zkus to znovu.",
      issuer: "Přihlášení nepocházelo z Discordu.",
      oauth: "Discord přihlášení se nepodařilo. Zkus to znovu.",
      profile: "Nepodařilo se načíst Discord profil.",
      guild_config: "Nepodařilo se ověřit Discord server.",
      not_member: "Pro použití OÁZA PLAYER se nejdřív připoj na Discord server."
    };
    return messages[code] || "Přihlášení se nepodařilo. Zkus to znovu.";
  }

  async function completeDiscordRedirect() {
    const currentUrl = new URL(window.location.href);
    const code = currentUrl.searchParams.get("discord_code");
    const error = currentUrl.searchParams.get("discord_error");

    if (!code && !error) return false;

    currentUrl.searchParams.delete("discord_code");
    currentUrl.searchParams.delete("discord_error");
    window.history.replaceState({}, document.title, currentUrl.pathname + currentUrl.hash);

    if (error) {
      showLogin(getOAuthErrorMessage(error));
      return true;
    }

    try {
      setMessage(loginMessage, "Ověřuji přihlášení přes Discord…");
      const result = await request("/api/auth/exchange", {
        method: "POST",
        body: { code }
      }, false);

      sessionStorage.setItem(TOKEN_KEY, result.token);
      if (result.user) sessionStorage.setItem(USER_KEY, JSON.stringify(result.user));
      showPlayer();
      return true;
    } catch (requestError) {
      showLogin(requestError.message);
      return true;
    }
  }

  function showLoggedInUser() {
    const target = $("loggedInAs");
    if (!target) return;
    try {
      const user = JSON.parse(sessionStorage.getItem(USER_KEY) || "null");
      target.textContent = user?.displayName
        ? "Přihlášen jako " + user.displayName + " přes Discord"
        : "";
    } catch {
      target.textContent = "";
    }
  }

  function fillSelect(select, items, placeholder) {
    select.replaceChildren();
    if (!items.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = placeholder;
      select.append(option);
      select.disabled = true;
      return;
    }

    items.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      select.append(option);
    });
    select.disabled = false;
  }

  async function loadGuilds() {
    if (loadingGuilds || !sessionStorage.getItem(TOKEN_KEY)) return;
    loadingGuilds = true;
    guildSelect.disabled = true;
    channelSelect.disabled = true;
    setMessage(playerMessage, "Načítám Discord servery…");

    try {
      const result = await request("/api/control/guilds");
      const guilds = Array.isArray(result.guilds) ? result.guilds : [];
      fillSelect(guildSelect, guilds, "Bot není na žádném tvém serveru");
      if (!guilds.length) {
        fillSelect(channelSelect, [], "Nejdřív přidej OÁZA PLAYER na server");
        connectionState.textContent = "Žádný dostupný server";
        setMessage(playerMessage, "OÁZA PLAYER zatím není přidaný na žádný z tvých serverů.", true);
        renderStatus(null);
        return;
      }

      if (!guilds.some((guild) => guild.id === guildSelect.value)) {
        guildSelect.value = guilds[0].id;
      }

      await loadChannels();
      setMessage(playerMessage, "");
    } catch (error) {
      setMessage(playerMessage, error.message, true);
    } finally {
      loadingGuilds = false;
    }
  }

  async function loadChannels() {
    const guildId = guildSelect.value;
    if (!guildId) {
      fillSelect(channelSelect, [], "Nejdřív vyber server");
      return;
    }

    channelSelect.disabled = true;
    setMessage(playerMessage, "Načítám hlasové kanály…");
    try {
      const result = await request("/api/control/channels?guildId=" + encodeURIComponent(guildId));
      const channels = Array.isArray(result.channels) ? result.channels : [];
      const formatted = channels.map((channel) => ({
        id: channel.id,
        name: channel.category ? channel.category + " / " + channel.name : channel.name
      }));
      fillSelect(channelSelect, formatted, "Žádný dostupný hlasový kanál");
      if (!channels.length) {
        setMessage(playerMessage, "Na tomto serveru nemáš přístup k žádnému hlasovému kanálu, kam se může připojit bot.", true);
        renderStatus(null);
      } else {
        setMessage(playerMessage, "");
        await refreshStatus();
      }
    } catch (error) {
      fillSelect(channelSelect, [], "Kanály se nepodařilo načíst");
      setMessage(playerMessage, error.message, true);
    }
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
    if (!status) {
      connectionState.textContent = "Vyber server a kanál";
      connectionState.classList.remove("is-online");
      $("modeLabel").textContent = "PŘEHRÁVAČ PŘIPRAVEN";
      $("currentTitle").textContent = "Zatím nic nehraje";
      $("currentAuthor").textContent = "Vyber server a hlasový kanál.";
      $("voiceInfo").textContent = "";
      $("pauseButton").disabled = true;
      $("resumeButton").disabled = true;
      $("skipButton").disabled = true;
      $("stopButton").disabled = true;
      renderQueue([]);
      return;
    }

    if (!status.botOnline) {
      connectionState.textContent = "Bot je offline";
      connectionState.classList.remove("is-online");
    } else {
      connectionState.textContent = status.playing
        ? (status.paused ? "Pozastaveno" : "Právě hraje")
        : "Bot je online";
      connectionState.classList.add("is-online");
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
      ? "Discord hlasový kanál: " + status.voiceChannel
      : "Zvuk se přehrává v nastaveném hlasovém kanálu Discordu.";
    showLoggedInUser();

    $("pauseButton").disabled = !status.playing || status.paused;
    $("resumeButton").disabled = !status.paused;
    $("skipButton").disabled = status.mode !== "music";
    $("stopButton").disabled = status.mode === "idle" && !status.current;
    renderQueue(Array.isArray(status.queue) ? status.queue : []);
    renderStations(status.stations);
  }

  async function refreshStatus() {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const guildId = guildSelect.value;
    if (!token || !guildId || busy) return;
    try {
      const status = await request("/api/control/status?guildId=" + encodeURIComponent(guildId));
      renderStatus(status);
    } catch (error) {
      if (sessionStorage.getItem(TOKEN_KEY)) {
        setMessage(playerMessage, error.message, true);
      }
    }
  }

  async function runAction(path, body = {}, successMessage) {
    if (busy) return;
    const guildId = guildSelect.value;
    const channelId = channelSelect.value;
    if (!guildId) {
      setMessage(playerMessage, "Nejdřív vyber Discord server.", true);
      return;
    }

    const payload = { ...body, guildId };
    if (path === "/api/control/play" || path === "/api/control/radio") {
      if (!channelId) {
        setMessage(playerMessage, "Vyber hlasový kanál, kam se má bot připojit.", true);
        return;
      }
      payload.channelId = channelId;
    }

    busy = true;
    setMessage(playerMessage, "Provádím požadavek…");
    try {
      const result = await request(path, { method: "POST", body: payload });
      if (path === "/api/control/play") {
        if (result.isPlaylist) {
          const label = result.playlistName || result.title || "YouTube playlist";
          setMessage(
            playerMessage,
            `Playlist „${label}“ přidán do fronty (${result.addedCount || 0} skladeb).`
          );
        } else {
          setMessage(playerMessage, `Přidáno do přehrávání: ${result.title || body.query || "skladba"}.`);
        }
      } else {
        setMessage(playerMessage, successMessage || "Hotovo.");
      }
    } catch (error) {
      setMessage(playerMessage, error.message, true);
    } finally {
      busy = false;
    }
    await refreshStatus();
  }

  guildSelect.addEventListener("change", async () => {
    renderStatus(null);
    await loadChannels();
  });

  loginView.querySelector("#discordLoginButton")?.addEventListener("click", () => {
    setMessage(loginMessage, "Přesměrovávám na Discord…");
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
    sessionStorage.removeItem(USER_KEY);
    showLogin("Byl(a) jsi odhlášen(a).");
  });

  (async () => {
    const handledOAuthRedirect = await completeDiscordRedirect();
    if (handledOAuthRedirect) {
      if (sessionStorage.getItem(TOKEN_KEY)) await loadGuilds();
      return;
    }

    if (sessionStorage.getItem(TOKEN_KEY)) {
      showPlayer();
      await loadGuilds();
    } else {
      showLogin();
    }
  })();
})();