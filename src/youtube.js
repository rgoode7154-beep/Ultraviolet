export function isYouTubeUrl(value) {
	try {
		const hostname = new URL(value).hostname.toLowerCase();
		return hostname === "youtu.be" ||
			hostname === "youtube.com" ||
			hostname.endsWith(".youtube.com") ||
			hostname === "youtube-nocookie.com" ||
			hostname.endsWith(".youtube-nocookie.com");
	} catch {
		return false;
	}
}

export function getYouTubeEmbedUrl(value) {
	const url = new URL(value);
	const hostname = url.hostname.replace(/^www\./, "");
	let videoId = "";

	if (hostname === "youtu.be") {
		videoId = url.pathname.split("/").filter(Boolean)[0] || "";
	} else if (hostname === "youtube.com" || hostname === "m.youtube.com") {
		if (url.pathname === "/watch") {
			videoId = url.searchParams.get("v") || "";
		} else {
			videoId = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/)?.[1] || "";
		}
	}

	if (!/^[\w-]{11}$/.test(videoId)) return value;

	const embedUrl = new URL(`https://www.youtube.com/embed/${videoId}`);
	const start = url.searchParams.get("start") || url.searchParams.get("t");
	if (start && /^\d+$/.test(start)) embedUrl.searchParams.set("start", start);
	return embedUrl.href;
}
