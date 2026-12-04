import assert from "node:assert/strict";
import test from "node:test";
import { getYouTubeEmbedUrl, isYouTubeUrl } from "./youtube.js";

test("recognizes YouTube hosts without accepting lookalike domains", () => {
	assert.equal(isYouTubeUrl("https://www.youtube.com/watch?v=abcdefghijk"), true);
	assert.equal(isYouTubeUrl("https://youtu.be/abcdefghijk"), true);
	assert.equal(isYouTubeUrl("https://youtube.com.example.org/"), false);
	assert.equal(isYouTubeUrl("not a URL"), false);
});

test("converts YouTube watch links and preserves a numeric start time", () => {
	assert.equal(
		getYouTubeEmbedUrl("https://www.youtube.com/watch?v=abcdefghijk&t=42"),
		"https://www.youtube.com/embed/abcdefghijk?start=42"
	);
});

test("converts Shorts, live, and short links to the embed player", () => {
	for (const url of [
		"https://www.youtube.com/shorts/abcdefghijk",
		"https://www.youtube.com/live/abcdefghijk",
		"https://youtu.be/abcdefghijk",
	]) {
		assert.equal(getYouTubeEmbedUrl(url), "https://www.youtube.com/embed/abcdefghijk");
	}
});

test("leaves non-video YouTube pages and other hosts unchanged", () => {
	for (const url of [
		"https://www.youtube.com/",
		"https://www.youtube.com/@channel/live",
		"https://example.com/watch?v=abcdefghijk",
	]) {
		assert.equal(getYouTubeEmbedUrl(url), url);
	}
});
