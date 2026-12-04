import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Controller, config as controllerConfig } from "@mercuryworkshop/scramjet-controller";
import { defaultConfig } from "@mercuryworkshop/scramjet";
import EpoxyTransport from "@mercuryworkshop/epoxy-transport";
import { BareMuxConnection } from "@mercuryworkshop/bare-mux";
import {
	ArrowLeft,
	ArrowRight,
	Bookmark,
	Check,
	CircleHelp,
	Command,
	Compass,
	ExternalLink,
	Globe2,
	Code2,
	LoaderCircle,
	MessageCircle,
	Plus,
	Play,
	RotateCw,
	Search,
	Settings2,
	ShieldCheck,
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

const bookmarks = [
	{ title: "YouTube", url: "https://www.youtube.com" },
	{ title: "Discord", url: "https://discord.com/app" },
	{ title: "GitHub", url: "https://github.com" },
	{ title: "Reddit", url: "https://www.reddit.com" },
];

let scramjetControllerPromise;
let bareMuxConnectionPromise;

function readSetting(key, fallback) {
	try {
		return localStorage.getItem(key) || fallback;
	} catch {
		return fallback;
	}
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

function getWispUrl() {
	const protocol = location.protocol === "https:" ? "wss:" : "ws:";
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

function configureBareMux() {
	if (!bareMuxConnectionPromise) {
		bareMuxConnectionPromise = (async () => {
			const connection = new BareMuxConnection("/bare-mux/worker.js");
			await connection.setTransport("/epoxy/index.mjs", [{ wisp: getWispUrl() }]);
			return connection;
		})();
	}
	return bareMuxConnectionPromise;
}

async function getScramjetController() {
	if (!scramjetControllerPromise) {
		scramjetControllerPromise = (async () => {
			const registration = await navigator.serviceWorker.register("/scram/sw.js", { scope: "/scram/" });
			const serviceworker = await waitForActiveWorker(registration);
			const config = {
				...controllerConfig,
				prefix: "/scram/",
				scramjetPath: "/scramjet/scramjet.js",
				injectPath: "/controller/controller.inject.js",
				wasmPath: "/scramjet/scramjet.wasm",
				virtualWasmPath: "scramjet.wasm.js",
			};
			const controller = new Controller({
				serviceworker,
				transport: new EpoxyTransport({ wisp: getWispUrl() }),
				config,
				scramjetConfig: defaultConfig,
			});
			await controller.wait();
			return controller;
		})();
	}
	return scramjetControllerPromise;
}

function App() {
	const [backend, setBackend] = useState(() => readSetting("ionium-backend", "scramjet"));
	const [searchEngine, setSearchEngine] = useState(() => readSetting("ionium-search", "DuckDuckGo"));
	const [tabs, setTabs] = useState([{ id: crypto.randomUUID(), history: [], index: -1 }]);
	const [activeId, setActiveId] = useState(tabs[0].id);
	const [address, setAddress] = useState("");
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [loading, setLoading] = useState(false);
	const [pageError, setPageError] = useState("");
	const [pageLoaded, setPageLoaded] = useState(false);
	const addressRef = useRef(null);
	const iframeRef = useRef(null);
	const frameRef = useRef(null);
	const timeoutRef = useRef(null);
	const activeTab = tabs.find((tab) => tab.id === activeId) || tabs[0];
	const currentUrl = activeTab?.history[activeTab.index] || "";

	useEffect(() => {
		localStorage.setItem("ionium-backend", backend);
	}, [backend]);

	useEffect(() => {
		localStorage.setItem("ionium-search", searchEngine);
	}, [searchEngine]);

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
				const frame = iframeRef.current;
				if (!frame) return;
				if (backend === "scramjet") {
					const controller = await getScramjetController();
					if (cancelled) return;
					if (frameRef.current?.tabId !== activeTab.id || frameRef.current?.element !== frame) {
						frameRef.current = { tabId: activeTab.id, element: frame, frame: controller.createFrame(frame) };
					}
					frameRef.current.frame.go(currentUrl);
				} else {
					await configureBareMux();
					const registration = await navigator.serviceWorker.register("/uv/sw.js", { scope: "/uv/" });
					await waitForActiveWorker(registration);
					if (cancelled) return;
					const encoded = window.__uv$config.encodeUrl(currentUrl);
					frame.src = `${window.__uv$config.prefix}${encoded}`;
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
	}, [activeTab?.id, backend, currentUrl]);

	useEffect(() => {
		function onKeyDown(event) {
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

	function closeTab(event, id) {
		event.stopPropagation();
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
		setAddress(destination);
		addressRef.current?.blur();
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
		window.open("about:blank", "_blank", "noopener,noreferrer");
	}

	function onFrameLoad(event) {
		try {
			if (event.currentTarget.contentWindow.location.href === "about:blank") return;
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
								<button className={`tab ${tab.id === activeId ? "active" : ""}`} role="tab" aria-selected={tab.id === activeId} key={tab.id} onClick={() => setActiveId(tab.id)}>
									<span className="tab-favicon"><Globe2 size={13} /></span>
									<span className="tab-label">{label}</span>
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
						<button className="icon-button cloaker-button" aria-label="Open blank cloaker tab" title="Open about:blank tab" onClick={cloakTab}><ExternalLink size={16} /></button>
					</div>
				</div>

				<nav className="bookmarks-bar" aria-label="Bookmarks">
					<div className="bookmark-section-label"><Bookmark size={13} /><span>Favourites</span></div>
					{bookmarks.map((bookmark) => <button key={bookmark.title} className="bookmark-link" onClick={() => navigateTo(bookmark.url)}>{bookmark.title}</button>)}
					<span className="bookmark-spacer" />
					<button className="engine-indicator" onClick={() => setSettingsOpen(true)}><span className={`engine-dot ${backend}`} />{backend === "scramjet" ? "Scramjet" : "Ultraviolet"}<span className="engine-divider" />Local session</button>
				</nav>
			</header>

			<main className="browser-view">
				{currentUrl ? (
					<div className="page-stage">
						<iframe key={`${activeTab.id}-${backend}`} ref={iframeRef} title="Proxied page" className={`page-frame ${pageLoaded ? "visible" : ""}`} onLoad={onFrameLoad} />
						{loading && <div className="page-state loading-state"><LoaderCircle className="spin" size={22} /><span>Connecting securely</span><small>{new URL(currentUrl).hostname}</small></div>}
						{pageError && <div className="page-state error-state"><div className="error-icon"><CircleHelp size={20} /></div><h2>Page unavailable</h2><p>{pageError}</p><div className="error-actions"><button className="primary-button" onClick={reload}><RotateCw size={15} /> Try again</button><button className="subtle-button" onClick={addTab}>New tab</button></div></div>}
					</div>
				) : (
					<NewTab searchEngine={searchEngine} navigateTo={navigateTo} setSettingsOpen={setSettingsOpen} />
				)}
			</main>

			{settingsOpen && <SettingsModal backend={backend} setBackend={setBackend} searchEngine={searchEngine} setSearchEngine={setSearchEngine} onClose={() => setSettingsOpen(false)} />}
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

function SettingsModal({ backend, setBackend, searchEngine, setSearchEngine, onClose }) {
	useEffect(() => {
		function onKeyDown(event) {
			if (event.key === "Escape") onClose();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onClose]);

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
				<div className="modal-note"><ShieldCheck size={15} /><span>Proxy routes are served by this local Ionium instance.</span></div>
				<footer className="modal-footer"><span>IONIUM <b>0.1</b></span><button className="primary-button" onClick={onClose}>Done</button></footer>
			</section>
		</div>
	);
}

createRoot(document.getElementById("root")).render(<App />);