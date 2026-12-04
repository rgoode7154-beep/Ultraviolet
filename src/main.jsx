import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Controller, config as controllerConfig } from "@mercuryworkshop/scramjet-controller";
import { defaultConfig } from "@mercuryworkshop/scramjet";
import EpoxyTransport from "@mercuryworkshop/epoxy-transport";
import { BareMuxConnection } from "@mercuryworkshop/bare-mux";
import { getYouTubeEmbedUrl, isYouTubeUrl } from "./youtube.js";
import {
	ArrowLeft,
	ArrowRight,
	Bookmark,
	BookmarkCheck,
	Check,
	CircleHelp,
	Command,
	Compass,
	Copy,
	ExternalLink,
	Globe2,
	Code2,
	History,
	LoaderCircle,
	MessageCircle,
	Plus,
	Pin,
	Play,
	RotateCw,
	Search,
	Settings2,
	ShieldCheck,
	Shuffle,
	Sparkles,
	X,
} from "lucide-react";
import "./style.css";

const shortcuts = [
	{ name: "YouTube", host: "youtube.com", url: "https://www.youtube.com", icon: Play, tint: "red" },
	{ name: "Discord", host: "discord.com", url: "https://discord.com/app", icon: MessageCircle, tint: "violet" },
	{ name: "GitHub", host: "github.com", url: "https://github.com", icon: Code2, tint: "light" },
	{ name: "Reddit", host: "reddit.com", url: "https://www.reddit.com", icon: Globe2, tint: "orange" },
];

const defaultBookmarks = [
	{ title: "YouTube", url: "https://www.youtube.com" },
	{ title: "Discord", url: "https://discord.com/app" },
	{ title: "GitHub", url: "https://github.com" },
	{ title: "Reddit", url: "https://www.reddit.com" },
];

let scramjetControllerPromise;
let scramjetTransportUrl = null;
let bareMuxConnectionPromise;
let bareMuxTransportKey = null;

function appBasePath() {
	return new URL(".", document.baseURI).pathname.replace(/\/+$/, "");
}

function appAssetPath(path) {
	return `${appBasePath()}${path}`;
}

const cloakPresets = [
	{ id: "ionium", title: "Ionium", label: "Ionium", mark: "I", color: "#26351d" },
	{ id: "docs", title: "Google Docs", label: "Google Docs", mark: "D", color: "#4285f4" },
	{ id: "drive", title: "Google Drive", label: "Google Drive", mark: "D", color: "#168c58" },
	{ id: "campus", title: "Infinite Campus", label: "Infinite Campus", mark: "IC", color: "#315d8a" },
	{ id: "canvas", title: "Canvas", label: "Canvas", mark: "C", color: "#d94c32" },
];

function faviconDataUrl(preset) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="${preset.color}"/><text x="32" y="43" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="${preset.mark.length > 1 ? 27 : 39}" font-weight="700">${preset.mark}</text></svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function normalizePanicUrl(value) {
	try {
		const url = new URL(value.includes("://") ? value : `https://${value}`);
		return ["http:", "https:"].includes(url.protocol) ? url.href : "https://google.com/";
	} catch {
		return "https://google.com/";
	}
}

function displayKey(key) {
	if (key === "`") return "Backtick (`)";
	if (key === " ") return "Space";
	return key;
}

function readSetting(key, fallback) {
	try {
		return localStorage.getItem(key) || fallback;
	} catch {
		return fallback;
	}
}

function readSearchEngine() {
	return readSetting("ionium-search", "DuckDuckGo") === "Google" ? "Google" : "DuckDuckGo";
}

function readJsonSetting(key, fallback, validate) {
	try {
		const value = JSON.parse(localStorage.getItem(key));
		return validate(value) ? value : fallback;
	} catch {
		return fallback;
	}
}

function saveJsonSetting(key, value) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch (error) {
		console.error(`Unable to save ${key} in local storage.`, error);
	}
}

function loadTabs() {
	const stored = readJsonSetting("ionium-tabs", null, (value) =>
		Array.isArray(value) &&
		value.length > 0 &&
		value.every((tab) =>
			tab &&
			typeof tab.id === "string" &&
			Array.isArray(tab.history) &&
			tab.history.every((url) => typeof url === "string") &&
			Number.isInteger(tab.index) &&
			tab.index >= -1 &&
			tab.index < tab.history.length &&
			(tab.pinned === undefined || typeof tab.pinned === "boolean")
		)
	);
	return stored || [{ id: crypto.randomUUID(), history: [], index: -1 }];
}

function loadBookmarks() {
	return readJsonSetting("ionium-bookmarks", defaultBookmarks, (value) =>
		Array.isArray(value) &&
		value.every((bookmark) =>
			bookmark &&
			typeof bookmark.title === "string" &&
			typeof bookmark.url === "string" &&
			/^https?:\/\//i.test(bookmark.url)
		)
	);
}

function loadHistory() {
	return readJsonSetting("ionium-history", [], (value) =>
		Array.isArray(value) &&
		value.every((entry) =>
			entry &&
			typeof entry.title === "string" &&
			typeof entry.url === "string" &&
			/^https?:\/\//i.test(entry.url) &&
			typeof entry.visitedAt === "number"
		)
	);
}

function normalizeAddress(input, searchEngine) {
	const value = input.trim();
	if (!value) return null;
	if (/^https?:\/\//i.test(value)) return value;
	if (/^[\w-]+(?:\.[\w-]+)+(?:[/:?#].*)?$/i.test(value)) return `https://${value}`;
	if (/^localhost(?::\d+)?(?:\/.*)?$/i.test(value)) return `http://${value}`;
	const endpoint = searchEngine === "Google" ? "https://www.google.com/search?q=" : "https://duckduckgo.com/?q=";
	return endpoint + encodeURIComponent(value);
}

	function normalizeWispUrl(value) {
	const endpoint = value.trim();
	if (!endpoint) return "";
	const url = new URL(endpoint);
	if (url.protocol !== "ws:" && url.protocol !== "wss:") {
		throw new Error("Wisp endpoints must use ws:// or wss://.");
	}
	if (url.username || url.password) {
		throw new Error("Wisp endpoints cannot include credentials in the URL.");
	}
	if (location.protocol === "https:" && url.protocol !== "wss:") {
		throw new Error("Use wss:// for a secure Ionium page.");
	}
	return url.href;
}

function getWispUrl(customWispUrl = "") {
	if (customWispUrl.trim()) return normalizeWispUrl(customWispUrl);
	const protocol = location.protocol === "https:" ? "wss:" : "ws:";
	if (location.protocol === "https:" && appBasePath() !== "") {
		return "wss://wisp.mercurywork.shop/";
	}
	return `${protocol}//${location.host}/wisp/`;
}

function waitForActiveWorker(registration) {
	const worker = registration.active || registration.waiting || registration.installing;
	if (!worker) return Promise.reject(new Error("Service worker registration has no worker."));
	if (worker.state === "activated") return Promise.resolve(worker);
	return new Promise((resolve, reject) => {
		const onStateChange = () => {
			if (worker.state === "activated") {
				worker.removeEventListener("statechange", onStateChange);
				resolve(worker);
			} else if (worker.state === "redundant") {
				worker.removeEventListener("statechange", onStateChange);
				reject(new Error("Service worker failed to activate."));
			}
		};
		worker.addEventListener("statechange", onStateChange);
		onStateChange();
	});
}

function configureBareMux(transport, wispUrl) {
	if (!bareMuxConnectionPromise) {
		bareMuxConnectionPromise = Promise.resolve(new BareMuxConnection(appAssetPath("/bare-mux/worker.js")));
	}
	return bareMuxConnectionPromise.then(async (connection) => {
		const transportKey = `${transport}:${wispUrl}`;
		if (bareMuxTransportKey !== transportKey) {
			const path = appAssetPath(transport === "libcurl" ? "/libcurl/index.mjs" : "/epoxy/index.mjs");
			await connection.setTransport(path, [{ wisp: wispUrl }]);
			bareMuxTransportKey = transportKey;
		}
		return connection;
	});
}

async function getScramjetController(wispUrl) {
	if (!scramjetControllerPromise) {
		scramjetControllerPromise = (async () => {
			const registration = await navigator.serviceWorker.register(appAssetPath("/scram/sw.js"), { scope: appAssetPath("/scram/") });
			const serviceworker = await waitForActiveWorker(registration);
			const config = {
				...controllerConfig,
				prefix: appAssetPath("/scram/"),
				scramjetPath: appAssetPath("/scramjet/scramjet.js"),
				injectPath: appAssetPath("/controller/controller.inject.js"),
				wasmPath: appAssetPath("/scramjet/scramjet.wasm"),
				virtualWasmPath: "scramjet.wasm.js",
			};
			const controller = new Controller({
				serviceworker,
				transport: new EpoxyTransport({ wisp: wispUrl }),
				config,
				scramjetConfig: defaultConfig,
			});
			await controller.wait();
			scramjetTransportUrl = wispUrl;
			return controller;
		})();
	}
	return scramjetControllerPromise.then((controller) => {
		if (scramjetTransportUrl !== wispUrl) {
			controller.setTransport(new EpoxyTransport({ wisp: wispUrl }));
			scramjetTransportUrl = wispUrl;
		}
		return controller;
	});
}

function App() {
	const [backend, setBackend] = useState(() => readSetting("ionium-backend", "scramjet"));
	const [searchEngine, setSearchEngine] = useState(readSearchEngine);
	const [transport, setTransport] = useState(() => readSetting("ionium-transport", "epoxy"));
	const [customWispUrl, setCustomWispUrl] = useState(() => readSetting("ionium-wisp-url", ""));
	const [cloakPreset, setCloakPreset] = useState(() => readSetting("ionium-cloak", "ionium"));
	const [panicKey, setPanicKey] = useState(() => readSetting("ionium-panic-key", "`"));
	const [panicUrl, setPanicUrl] = useState(() => readSetting("ionium-panic-url", "https://google.com/"));
	const [tabs, setTabs] = useState(loadTabs);
	const [activeId, setActiveId] = useState(() => {
		const storedId = readSetting("ionium-active-tab", "");
		return tabs.some((tab) => tab.id === storedId) ? storedId : tabs[0].id;
	});
	const [bookmarks, setBookmarks] = useState(loadBookmarks);
	const [history, setHistory] = useState(loadHistory);
	const [address, setAddress] = useState("");
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [historyOpen, setHistoryOpen] = useState(false);
	const [tabMenu, setTabMenu] = useState(null);
	const [loading, setLoading] = useState(false);
	const [pageError, setPageError] = useState("");
	const [pageLoaded, setPageLoaded] = useState(false);
	const addressRef = useRef(null);
	const iframeRef = useRef(null);
	const frameRef = useRef(null);
	const timeoutRef = useRef(null);
	const panicConfigRef = useRef({ key: panicKey, url: panicUrl });
	const panicFrameListenerRef = useRef(null);
	const activeTab = tabs.find((tab) => tab.id === activeId) || tabs[0];
	const currentUrl = activeTab?.history[activeTab.index] || "";
	const isBookmarked = bookmarks.some((bookmark) => bookmark.url === currentUrl);

	useEffect(() => saveJsonSetting("ionium-tabs", tabs), [tabs]);
	useEffect(() => {
		try {
			localStorage.setItem("ionium-active-tab", activeId);
		} catch (error) {
			console.error("Unable to save the active tab in local storage.", error);
		}
	}, [activeId]);
	useEffect(() => saveJsonSetting("ionium-bookmarks", bookmarks), [bookmarks]);
	useEffect(() => saveJsonSetting("ionium-history", history), [history]);

	useEffect(() => {
		localStorage.setItem("ionium-backend", backend);
	}, [backend]);

	useEffect(() => {
		localStorage.setItem("ionium-search", searchEngine);
	}, [searchEngine]);

	useEffect(() => {
		localStorage.setItem("ionium-transport", transport);
	}, [transport]);

	useEffect(() => {
		localStorage.setItem("ionium-wisp-url", customWispUrl);
	}, [customWispUrl]);

	useEffect(() => {
		localStorage.setItem("ionium-cloak", cloakPreset);
		const preset = cloakPresets.find((item) => item.id === cloakPreset) || cloakPresets[0];
		document.title = preset.title;
		let icon = document.querySelector('link[rel="icon"]');
		if (!icon) {
			icon = document.createElement("link");
			icon.rel = "icon";
			document.head.append(icon);
		}
		icon.href = preset.id === "ionium" ? appAssetPath("/ionium.svg") : faviconDataUrl(preset);
	}, [cloakPreset]);

	useEffect(() => {
		localStorage.setItem("ionium-panic-key", panicKey);
		localStorage.setItem("ionium-panic-url", panicUrl);
		panicConfigRef.current = { key: panicKey, url: panicUrl };
	}, [panicKey, panicUrl]);

	useEffect(() => {
		setAddress(currentUrl);
		setPageError("");
		setPageLoaded(false);
		if (!currentUrl) {
			setLoading(false);
			return;
		}

		let cancelled = false;
		setLoading(true);
		clearTimeout(timeoutRef.current);
		timeoutRef.current = setTimeout(() => {
			if (!cancelled) {
				setLoading(false);
				setPageError("This page is taking longer than expected to respond.");
			}
		}, 22000);

		async function navigate() {
			try {
				const wispUrl = getWispUrl(customWispUrl);
				const frame = iframeRef.current;
				if (!frame) return;
				if (backend === "scramjet") {
					const controller = await getScramjetController(wispUrl);
					if (cancelled) return;
					if (frameRef.current?.tabId !== activeTab.id || frameRef.current?.element !== frame) {
						frameRef.current = { tabId: activeTab.id, element: frame, frame: controller.createFrame(frame) };
					}
					frameRef.current.frame.go(getYouTubeEmbedUrl(currentUrl));
				} else {
					await configureBareMux(transport, wispUrl);
					const registration = await navigator.serviceWorker.register(appAssetPath("/uv/sw.js"), { scope: appAssetPath("/uv/") });
					await waitForActiveWorker(registration);
					if (cancelled) return;
					const encoded = window.__uv$config.encodeUrl(getYouTubeEmbedUrl(currentUrl));
					frame.src = `${appAssetPath("/uv/service/")}${encoded}`;
				}
			} catch (error) {
				if (!cancelled) {
					clearTimeout(timeoutRef.current);
					setLoading(false);
					setPageError(error instanceof Error ? error.message : "Unable to start the proxy engine.");
				}
			}
		}

		navigate();
		return () => {
			cancelled = true;
			clearTimeout(timeoutRef.current);
		};
	}, [activeTab?.id, backend, currentUrl, transport, customWispUrl]);

	function handlePanicKey(event) {
		const configuredKey = panicConfigRef.current.key;
		if (event.key.toLowerCase() !== configuredKey.toLowerCase()) return false;
		event.preventDefault();
		event.stopPropagation();
		event.stopImmediatePropagation();
		window.top.location.replace(normalizePanicUrl(panicConfigRef.current.url));
		return true;
	}

	function bindPanicKey(target) {
		if (panicFrameListenerRef.current) {
			const { window: previousWindow, listener } = panicFrameListenerRef.current;
			previousWindow.removeEventListener("keydown", listener, true);
		}
		const listener = (event) => handlePanicKey(event);
		target.addEventListener("keydown", listener, true);
		panicFrameListenerRef.current = { window: target, listener };
	}

	useEffect(() => {
		try {
			if (iframeRef.current?.contentWindow) bindPanicKey(iframeRef.current.contentWindow);
		} catch {}
		return () => {
			if (panicFrameListenerRef.current) {
				const { window: frameWindow, listener } = panicFrameListenerRef.current;
				frameWindow.removeEventListener("keydown", listener, true);
				panicFrameListenerRef.current = null;
			}
		};
	}, [activeTab?.id, backend, currentUrl, panicKey, panicUrl]);

	useEffect(() => {
		function onKeyDown(event) {
			if (handlePanicKey(event)) return;
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
				event.preventDefault();
				addressRef.current?.focus();
				addressRef.current?.select();
			}
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "t") {
				event.preventDefault();
				addTab();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	});

	function addTab() {
		const tab = { id: crypto.randomUUID(), history: [], index: -1 };
		setTabs((existing) => [...existing, tab]);
		setActiveId(tab.id);
		setAddress("");
	}

	function duplicateTab(id) {
		const source = tabs.find((tab) => tab.id === id);
		if (!source) return;
		const duplicate = { ...source, id: crypto.randomUUID(), pinned: false, history: [...source.history] };
		setTabs((existing) => {
			const index = existing.findIndex((tab) => tab.id === id);
			return [...existing.slice(0, index + 1), duplicate, ...existing.slice(index + 1)];
		});
		setActiveId(duplicate.id);
		setTabMenu(null);
	}

	function toggleTabPin(id) {
		setTabs((existing) => existing.map((tab) => tab.id === id ? { ...tab, pinned: !tab.pinned } : tab));
		setTabMenu(null);
	}

	function reorderTabs(fromId, toId) {
		if (!fromId || fromId === toId) return;
		setTabs((existing) => {
			const fromIndex = existing.findIndex((tab) => tab.id === fromId);
			const toIndex = existing.findIndex((tab) => tab.id === toId);
			if (fromIndex < 0 || toIndex < 0) return existing;
			const reordered = [...existing];
			const [moved] = reordered.splice(fromIndex, 1);
			reordered.splice(toIndex, 0, moved);
			return reordered;
		});
	}

	function closeTab(event, id) {
		event.stopPropagation();
		setTabMenu(null);
		if (tabs.length === 1) {
			const replacement = { id: crypto.randomUUID(), history: [], index: -1 };
			setTabs([replacement]);
			setActiveId(replacement.id);
			return;
		}
		const index = tabs.findIndex((tab) => tab.id === id);
		const remaining = tabs.filter((tab) => tab.id !== id);
		setTabs(remaining);
		if (activeId === id) setActiveId(remaining[Math.max(0, index - 1)].id);
	}

	function navigateTo(value) {
		const destination = normalizeAddress(value, searchEngine);
		if (!destination) return;
		setTabs((existing) => existing.map((tab) => {
			if (tab.id !== activeId) return tab;
			const history = tab.history.slice(0, tab.index + 1);
			history.push(destination);
			return { ...tab, history, index: history.length - 1 };
		}));
		setHistory((existing) => [
			{ title: new URL(destination).hostname.replace(/^www\./, ""), url: destination, visitedAt: Date.now() },
			...existing.filter((entry) => entry.url !== destination),
		].slice(0, 250));
		setAddress(destination);
		addressRef.current?.blur();
	}

	function toggleBookmark() {
		if (!currentUrl) return;
		setBookmarks((existing) => isBookmarked
			? existing.filter((bookmark) => bookmark.url !== currentUrl)
			: [...existing, { title: new URL(currentUrl).hostname.replace(/^www\./, ""), url: currentUrl }]);
	}

	function moveHistory(direction) {
		setTabs((existing) => existing.map((tab) => tab.id === activeId
			? { ...tab, index: tab.index + direction }
			: tab));
	}

	function reload() {
		if (!currentUrl) return;
		setPageLoaded(false);
		setLoading(true);
		if (backend === "scramjet" && frameRef.current?.tabId === activeTab.id) frameRef.current.frame.reload();
		else if (iframeRef.current) iframeRef.current.src = iframeRef.current.src;
	}

	function cloakTab() {
		const popup = window.open("about:blank", "_blank");
		if (!popup) return;
		popup.document.title = document.title;
		const iconHref = document.querySelector('link[rel="icon"]')?.href;
		if (iconHref) {
			const icon = popup.document.createElement("link");
			icon.rel = "icon";
			icon.href = iconHref;
			popup.document.head.append(icon);
		}
		popup.document.body.style.cssText = "margin:0;width:100vw;height:100vh;overflow:hidden";
		const frame = popup.document.createElement("iframe");
		frame.src = location.href;
		frame.title = "Ionium";
		frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
		popup.document.body.append(frame);
		popup.opener = null;
	}

	function onFrameLoad(event) {
		try {
			const frameWindow = event.currentTarget.contentWindow;
			if (frameWindow.location.href === "about:blank") return;
			bindPanicKey(frameWindow);
		} catch {}
		clearTimeout(timeoutRef.current);
		setLoading(false);
		setPageError("");
		setPageLoaded(true);
	}

	const canGoBack = activeTab?.index > 0;
	const canGoForward = activeTab?.index < activeTab?.history.length - 1;

	return (
		<div className="app-shell">
			<header className="browser-chrome">
				<div className="tab-row">
					<div className="brand-lockup" aria-label="Ionium">
						<div className="brand-mark"><span>I</span></div>
						<span className="brand-name">ionium</span>
					</div>
					<div className="tabs-scroll" role="tablist" aria-label="Browser tabs">
						{tabs.map((tab, index) => {
							const tabUrl = tab.history[tab.index];
							const label = tabUrl ? new URL(tabUrl).hostname.replace(/^www\./, "") : "New tab";
							return (
								<button
									className={`tab ${tab.id === activeId ? "active" : ""} ${tab.pinned ? "pinned" : ""}`}
									role="tab"
									aria-selected={tab.id === activeId}
									draggable
									key={tab.id}
									onClick={() => setActiveId(tab.id)}
									onContextMenu={(event) => {
										event.preventDefault();
										setTabMenu({ id: tab.id, x: event.clientX, y: event.clientY });
									}}
									onDragStart={(event) => {
										event.dataTransfer.effectAllowed = "move";
										event.dataTransfer.setData("text/plain", tab.id);
									}}
									onDragOver={(event) => event.preventDefault()}
									onDrop={(event) => {
										event.preventDefault();
										reorderTabs(event.dataTransfer.getData("text/plain"), tab.id);
									}}
								>
									<span className="tab-favicon"><Globe2 size={13} /></span>
									<span className="tab-label">{tab.pinned ? "" : label}</span>
									<span className="tab-index">{String(index + 1).padStart(2, "0")}</span>
									<span className="tab-close" role="button" aria-label="Close tab" onClick={(event) => closeTab(event, tab.id)}><X size={13} /></span>
								</button>
							);
						})}
						<button className="new-tab-button icon-button" aria-label="New tab" title="New tab" onClick={addTab}><Plus size={16} /></button>
					</div>
					<div className="window-actions"><button className="icon-button" aria-label="Open settings" title="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /></button></div>
				</div>

				<div className="navigation-row">
					<div className="nav-controls">
						<button className="icon-button" aria-label="Back" title="Back" disabled={!canGoBack} onClick={() => moveHistory(-1)}><ArrowLeft size={17} /></button>
						<button className="icon-button" aria-label="Forward" title="Forward" disabled={!canGoForward} onClick={() => moveHistory(1)}><ArrowRight size={17} /></button>
						<button className="icon-button" aria-label="Reload" title="Reload" onClick={reload}><RotateCw size={16} className={loading ? "spin" : ""} /></button>
					</div>
					<form className="address-form" onSubmit={(event) => { event.preventDefault(); navigateTo(address); }}>
						{currentUrl ? <ShieldCheck className="address-status" size={16} /> : <Search className="address-status" size={16} />}
						<input ref={addressRef} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Search or enter an address" aria-label="Search or enter an address" autoComplete="off" spellCheck="false" />
						<kbd><Command size={11} /> L</kbd>
					</form>
					<div className="nav-tools">
						<button className={`icon-button bookmark-current ${isBookmarked ? "saved" : ""}`} aria-label={isBookmarked ? "Remove bookmark" : "Bookmark this page"} title={isBookmarked ? "Remove bookmark" : "Bookmark this page"} disabled={!currentUrl} onClick={toggleBookmark}>{isBookmarked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}</button>
						<button className="icon-button" aria-label="Browsing history" title="Browsing history" onClick={() => setHistoryOpen(true)}><History size={16} /></button>
						{isYouTubeUrl(currentUrl) && <a className="icon-button youtube-direct-link" href={currentUrl} target="_blank" rel="noopener noreferrer" aria-label="Open YouTube directly outside the proxy" title="Open YouTube directly outside the proxy"><ExternalLink size={16} /></a>}
						<button className={`icon-button engine-quick-toggle ${backend}`} aria-label={`Switch to ${backend === "scramjet" ? "Ultraviolet" : "Scramjet"}`} title={`Switch to ${backend === "scramjet" ? "Ultraviolet" : "Scramjet"}`} onClick={() => setBackend(backend === "scramjet" ? "uv" : "scramjet")}><Shuffle size={16} /></button>
						<button className="icon-button cloaker-button" aria-label="Open Ionium in an about:blank pop-out" title="Open Ionium in an about:blank pop-out" onClick={cloakTab}><ExternalLink size={16} /></button>
					</div>
				</div>

				<nav className="bookmarks-bar" aria-label="Bookmarks">
					<div className="bookmark-section-label"><Bookmark size={13} /><span>Favourites</span></div>
					{bookmarks.map((bookmark) => <button key={bookmark.url} className="bookmark-link" onClick={() => navigateTo(bookmark.url)}>{bookmark.title}</button>)}
					<span className="bookmark-spacer" />
					<button className="engine-indicator" onClick={() => setSettingsOpen(true)}><span className={`engine-dot ${backend}`} />{backend === "scramjet" ? "Scramjet" : "Ultraviolet"}<span className="engine-divider" />Local session</button>
				</nav>
			</header>

			{tabMenu && (
				<>
					<button className="context-dismiss" aria-label="Close tab menu" onClick={() => setTabMenu(null)} />
					<div className="tab-context-menu" style={{ left: Math.min(tabMenu.x, window.innerWidth - 180), top: Math.min(tabMenu.y, window.innerHeight - 130) }} role="menu">
						<button role="menuitem" onClick={() => duplicateTab(tabMenu.id)}><Copy size={14} /> Duplicate tab</button>
						<button role="menuitem" onClick={() => toggleTabPin(tabMenu.id)}><Pin size={14} /> {tabs.find((tab) => tab.id === tabMenu.id)?.pinned ? "Unpin tab" : "Pin tab"}</button>
						<button role="menuitem" onClick={(event) => closeTab(event, tabMenu.id)}><X size={14} /> Close tab</button>
					</div>
				</>
			)}

			<main className="browser-view">
				{currentUrl ? (
					<div className="page-stage">
						<iframe
							key={`${activeTab.id}-${backend}`}
							ref={iframeRef}
							title="Proxied page"
							className={`page-frame ${pageLoaded ? "visible" : ""}`}
							allow="autoplay; encrypted-media; fullscreen; picture-in-picture; accelerometer; gyroscope; web-share"
							allowFullScreen
							onLoad={onFrameLoad}
						/>
						{loading && <div className="page-state loading-state"><LoaderCircle className="spin" size={22} /><span>Connecting securely</span><small>{new URL(currentUrl).hostname}</small></div>}
						{pageError && <div className="page-state error-state"><div className="error-icon"><CircleHelp size={20} /></div><h2>Page unavailable</h2><p>{pageError}</p><div className="error-actions"><button className="primary-button" onClick={reload}><RotateCw size={15} /> Try again</button><button className="subtle-button" onClick={() => setBackend(backend === "scramjet" ? "uv" : "scramjet")}>Try {backend === "scramjet" ? "Ultraviolet" : "Scramjet"}</button><button className="subtle-button" onClick={addTab}>New tab</button></div></div>}
					</div>
				) : (
					<NewTab searchEngine={searchEngine} navigateTo={navigateTo} setSettingsOpen={setSettingsOpen} />
				)}
			</main>

			{historyOpen && <HistoryModal entries={history} navigateTo={(url) => { navigateTo(url); setHistoryOpen(false); }} onClear={() => setHistory([])} onClose={() => setHistoryOpen(false)} />}
			{settingsOpen && <SettingsModal backend={backend} setBackend={setBackend} searchEngine={searchEngine} setSearchEngine={setSearchEngine} transport={transport} setTransport={setTransport} customWispUrl={customWispUrl} setCustomWispUrl={setCustomWispUrl} cloakPreset={cloakPreset} setCloakPreset={setCloakPreset} panicKey={panicKey} setPanicKey={setPanicKey} panicUrl={panicUrl} setPanicUrl={setPanicUrl} onClose={() => setSettingsOpen(false)} />}
		</div>
	);
}

function LocalClock() {
	const [now, setNow] = useState(() => new Date());
	const [use24Hour, setUse24Hour] = useState(() => readSetting("ionium-clock-24h", "false") === "true");
	const [showSeconds, setShowSeconds] = useState(() => readSetting("ionium-clock-seconds", "true") === "true");
	const [compactDate, setCompactDate] = useState(() => readSetting("ionium-clock-compact-date", "false") === "true");
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

	useEffect(() => {
		let timeout;
		function updateClock() {
			setNow(new Date());
			timeout = window.setTimeout(updateClock, 1000 - (Date.now() % 1000));
		}
		timeout = window.setTimeout(updateClock, 1000 - (Date.now() % 1000));
		return () => window.clearTimeout(timeout);
	}, []);

	useEffect(() => {
		try {
			localStorage.setItem("ionium-clock-24h", String(use24Hour));
		} catch (error) {
			console.error("Unable to save the clock format preference.", error);
		}
	}, [use24Hour]);

	useEffect(() => {
		try {
			localStorage.setItem("ionium-clock-seconds", String(showSeconds));
		} catch (error) {
			console.error("Unable to save the clock seconds preference.", error);
		}
	}, [showSeconds]);

	useEffect(() => {
		try {
			localStorage.setItem("ionium-clock-compact-date", String(compactDate));
		} catch (error) {
			console.error("Unable to save the clock date preference.", error);
		}
	}, [compactDate]);

	const time = new Intl.DateTimeFormat(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		second: showSeconds ? "2-digit" : undefined,
		hour12: !use24Hour,
	}).format(now);
	const date = new Intl.DateTimeFormat(undefined, compactDate
		? { dateStyle: "medium" }
		: { weekday: "long", month: "long", day: "numeric", year: "numeric" }
	).format(now);

	return (
		<div className="local-clock" aria-label={`Local time in ${timeZone}`}>
			<time className="clock-time">{time}</time>
			<div className="clock-date">{date}<span>{timeZone}</span></div>
			<div className="clock-options">
				<button onClick={() => setUse24Hour((value) => !value)} aria-label={`Switch to ${use24Hour ? "12" : "24"}-hour time`}>{use24Hour ? "24H" : "12H"}</button>
				<button onClick={() => setShowSeconds((value) => !value)} aria-pressed={showSeconds}>{showSeconds ? "SEC ON" : "SEC OFF"}</button>
				<button onClick={() => setCompactDate((value) => !value)} aria-pressed={compactDate}>{compactDate ? "SHORT DATE" : "LONG DATE"}</button>
			</div>
		</div>
	);
}

function HistoryModal({ entries, navigateTo, onClear, onClose }) {
	const [query, setQuery] = useState("");
	const filteredEntries = entries.filter((entry) =>
		`${entry.title} ${entry.url}`.toLowerCase().includes(query.trim().toLowerCase())
	);

	return (
		<div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
			<section className="history-modal" role="dialog" aria-modal="true" aria-labelledby="history-title">
				<header className="modal-header">
					<div><span className="modal-kicker">IONIUM / YOUR ACTIVITY</span><h2 id="history-title">Browsing history</h2></div>
					<button className="icon-button" onClick={onClose} aria-label="Close history"><X size={18} /></button>
				</header>
				<div className="history-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search history" aria-label="Search browsing history" autoFocus /></div>
				<div className="history-list">
					{filteredEntries.length ? filteredEntries.map((entry) => (
						<button key={`${entry.url}-${entry.visitedAt}`} className="history-entry" onClick={() => navigateTo(entry.url)}>
							<span className="history-entry-icon"><Globe2 size={15} /></span>
							<span className="history-entry-copy"><strong>{entry.title}</strong><small>{entry.url}</small></span>
							<time dateTime={new Date(entry.visitedAt).toISOString()}>{new Date(entry.visitedAt).toLocaleString()}</time>
						</button>
					)) : <p className="history-empty">{query ? "No matching pages." : "Pages you visit will appear here."}</p>}
				</div>
				<footer className="modal-footer"><button className="subtle-button" onClick={onClear} disabled={!entries.length}>Clear history</button><button className="primary-button" onClick={onClose}>Done</button></footer>
			</section>
		</div>
	);
}

function NewTab({ searchEngine, navigateTo, setSettingsOpen }) {
	const [query, setQuery] = useState("");
	const inputRef = useRef(null);
	return (
		<section className="newtab-page">
			<div className="newtab-grid" />
			<div className="newtab-content">
				<LocalClock />
				<div className="welcome-mark"><div className="welcome-mark-core">I</div><div className="orbit orbit-one" /><div className="orbit orbit-two" /></div>
				<p className="eyebrow"><span className="eyebrow-line" />YOUR SPACE, IN MOTION<span className="eyebrow-line" /></p>
				<h1>Good to see you<span className="period">.</span></h1>
				<p className="welcome-copy">Where would you like to go?</p>
				<form className="dashboard-search" onSubmit={(event) => { event.preventDefault(); navigateTo(query); }}>
					<Search size={19} />
					<input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search with ${searchEngine}`} aria-label="Search the web" autoFocus />
					<button className="search-submit" aria-label="Search"><ArrowRight size={17} /></button>
				</form>
				<div className="shortcuts-heading"><span>QUICK ACCESS</span><button onClick={() => setSettingsOpen(true)}><Settings2 size={13} /> EDIT</button></div>
				<div className="shortcut-grid">
					{shortcuts.map(({ name, host, url, icon: Icon, tint }, index) => (
						<button key={name} className="shortcut" style={{ "--shortcut-delay": `${index * 70}ms` }} onClick={() => navigateTo(url)}>
							<span className={`shortcut-icon ${tint}`}><Icon size={20} strokeWidth={1.8} /></span>
							<span className="shortcut-meta"><strong>{name}</strong><small>{host}</small></span>
							<ArrowRight className="shortcut-arrow" size={15} />
						</button>
					))}
				</div>
				<div className="dashboard-foot"><span><ShieldCheck size={14} /> Private session</span><span className="foot-divider" /><span>IONIUM BROWSER</span><button onClick={() => inputRef.current?.focus()}><Sparkles size={14} /> Explore</button></div>
			</div>
			<button className="dashboard-settings" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /></button>
		</section>
	);
}

function SettingsModal({ backend, setBackend, searchEngine, setSearchEngine, transport, setTransport, customWispUrl, setCustomWispUrl, cloakPreset, setCloakPreset, panicKey, setPanicKey, panicUrl, setPanicUrl, onClose }) {
	const [capturingKey, setCapturingKey] = useState(false);
	const [wispDraft, setWispDraft] = useState(customWispUrl);
	const [wispError, setWispError] = useState("");

	useEffect(() => {
		function onKeyDown(event) {
			if (event.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

	useEffect(() => {
		if (!capturingKey) return;
		function captureKey(event) {
			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
			setPanicKey(event.key);
			setCapturingKey(false);
		}
		window.addEventListener("keydown", captureKey, true);
		return () => window.removeEventListener("keydown", captureKey, true);
	}, [capturingKey, setPanicKey]);

	function applyWispUrl() {
		try {
			const normalizedUrl = normalizeWispUrl(wispDraft);
			setCustomWispUrl(normalizedUrl);
			setWispDraft(normalizedUrl);
			setWispError("");
		} catch (error) {
			setWispError(error instanceof Error ? error.message : "Enter a valid Wisp WebSocket URL.");
		}
	}

	function useLocalWisp() {
		setWispDraft("");
		setCustomWispUrl("");
		setWispError("");
	}

	return (
		<div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
			<section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
				<header className="modal-header"><div><span className="modal-kicker">IONIUM / PREFERENCES</span><h2 id="settings-title">Settings</h2></div><button className="icon-button" onClick={onClose} aria-label="Close settings"><X size={18} /></button></header>
				<div className="settings-section"><div className="section-title"><div className="section-symbol"><Compass size={17} /></div><div><h3>Proxy engine</h3><p>Choose how pages are rendered.</p></div></div>
					<div className="choice-list">
						{[{ id: "scramjet", title: "Scramjet", description: "Primary engine · Epoxy transport" }, { id: "uv", title: "Ultraviolet", description: "Compatibility fallback · Bare transport" }].map((item) => <button key={item.id} className={`choice-row ${backend === item.id ? "selected" : ""}`} onClick={() => setBackend(item.id)}><span className={`choice-engine-dot ${item.id}`} /><span className="choice-copy"><strong>{item.title}</strong><small>{item.description}</small></span><span className="choice-check">{backend === item.id && <Check size={15} />}</span></button>)}
					</div>
				</div>
				<div className="settings-section search-settings"><div className="section-title"><div className="section-symbol"><Search size={17} /></div><div><h3>Default search</h3><p>Used when you enter a search phrase.</p></div></div><div className="segmented-control">{["DuckDuckGo", "Google"].map((engine) => <button key={engine} className={searchEngine === engine ? "selected" : ""} onClick={() => setSearchEngine(engine)}>{engine}</button>)}</div></div>
				<div className="settings-section transport-settings"><div className="section-title"><div className="section-symbol"><Shuffle size={17} /></div><div><h3>Ultraviolet transport</h3><p>Bare-Mux transport used by the fallback engine.</p></div></div><div className="segmented-control">{[{ id: "epoxy", label: "Epoxy" }, { id: "libcurl", label: "Libcurl" }].map((item) => <button key={item.id} className={transport === item.id ? "selected" : ""} onClick={() => setTransport(item.id)}>{item.label}</button>)}</div></div>
				<div className="settings-section wisp-settings"><div className="section-title"><div className="section-symbol"><Globe2 size={17} /></div><div><h3>Wisp server</h3><p>WebSocket endpoint used by both proxy engines.</p></div></div><label className="wisp-label" htmlFor="wisp-endpoint">Custom endpoint</label><div className="wisp-input-row"><input id="wisp-endpoint" className="wisp-input" type="text" inputMode="url" autoComplete="url" spellCheck="false" value={wispDraft} onChange={(event) => setWispDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") applyWispUrl(); }} placeholder={getWispUrl()} /><button className="primary-button wisp-apply" onClick={applyWispUrl}>Apply</button></div>{wispError && <p className="wisp-error" role="alert">{wispError}</p>}<div className="wisp-active"><span className={`wisp-dot ${customWispUrl ? "custom" : "local"}`} /><span>{customWispUrl ? "Custom" : "Local"}: <code>{getWispUrl(customWispUrl)}</code></span></div><button className="wisp-reset" onClick={useLocalWisp}>Use local Wisp</button></div>
				<div className="settings-section cloak-settings"><div className="section-title"><div className="section-symbol"><Globe2 size={17} /></div><div><h3>Tab appearance</h3><p>Set the browser tab title and icon.</p></div></div><div className="cloak-grid">{cloakPresets.map((preset) => <button key={preset.id} className={`cloak-option ${cloakPreset === preset.id ? "selected" : ""}`} onClick={() => setCloakPreset(preset.id)}><span className="cloak-icon" style={{ backgroundColor: preset.color }}>{preset.mark}</span><span>{preset.label}</span>{cloakPreset === preset.id && <Check size={14} />}</button>)}</div></div>
				<div className="settings-section panic-settings"><div className="section-title"><div className="section-symbol panic-symbol"><ExternalLink size={16} /></div><div><h3>Panic key</h3><p>Redirect this window from the app or a proxied page.</p></div></div><div className="panic-controls"><button className={`panic-key-button ${capturingKey ? "capturing" : ""}`} onClick={() => setCapturingKey(true)}>{capturingKey ? "Press any key" : displayKey(panicKey)}</button><label className="panic-url-label" htmlFor="panic-url">Redirect URL</label><input id="panic-url" className="panic-url-input" type="url" value={panicUrl} onChange={(event) => setPanicUrl(event.target.value)} placeholder="https://google.com/" /></div></div>
				<div className="modal-note"><ShieldCheck size={15} /><span>Proxy routes are served by this local Ionium instance.</span></div>
				<footer className="modal-footer"><span>IONIUM <b>0.1</b></span><button className="primary-button" onClick={onClose}>Done</button></footer>
			</section>
		</div>
	);
}

createRoot(document.getElementById("root")).render(<App />);