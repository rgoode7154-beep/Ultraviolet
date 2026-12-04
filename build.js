import { rimraf } from "rimraf";
import { cp, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { execSync } from "node:child_process";

// read version from package.json
const pkg = JSON.parse(await readFile("package.json"));
process.env.ULTRAVIOLET_VERSION = pkg.version;

const isDevelopment = process.argv.includes("--dev");

await rimraf("dist");
await mkdir("dist");

// don't compile these files
await copyFile("src/sw.js", "dist/sw.js");
await copyFile("src/uv.config.js", "dist/uv.config.js");

await mkdir("public/uv", { recursive: true });
await mkdir("public/scramjet", { recursive: true });
await mkdir("public/controller", { recursive: true });
await mkdir("public/epoxy", { recursive: true });
await mkdir("public/libcurl", { recursive: true });
await mkdir("public/bare-mux", { recursive: true });
await mkdir("public/assets", { recursive: true });

await cp("node_modules/@mercuryworkshop/scramjet/dist", "public/scramjet", { recursive: true });
await cp("node_modules/@mercuryworkshop/scramjet-controller/dist", "public/controller", { recursive: true });
await cp("node_modules/@mercuryworkshop/epoxy-transport/dist", "public/epoxy", { recursive: true });
await cp("node_modules/@mercuryworkshop/libcurl-transport/dist", "public/libcurl", { recursive: true });
await cp("node_modules/@mercuryworkshop/bare-mux/dist", "public/bare-mux", { recursive: true });
await cp("node_modules/@mercuryworkshop/epoxy-tls/full", "public/assets", { recursive: true });
await copyFile("src/uv.config.js", "public/uv/uv.config.js");

let builder = await build({
	platform: "browser",
	sourcemap: true,
	minify: !isDevelopment,
	entryPoints: {
		"uv.bundle": "./src/rewrite/index.js",
		"uv.client": "./src/client/index.js",
		"uv.handler": "./src/uv.handler.js",
		"uv.sw": "./src/uv.sw.js",
	},
	define: {
		"process.env.ULTRAVIOLET_VERSION": JSON.stringify(
			process.env.ULTRAVIOLET_VERSION
		),
		"process.env.ULTRAVIOLET_COMMIT_HASH": (() => {
			try {
				let hash = JSON.stringify(
					execSync("git rev-parse --short HEAD", {
						encoding: "utf-8",
					}).replace(/\r?\n|\r/g, "")
				);

				return hash;
			} catch (e) {
				return "unknown";
			}
		})(),
	},
	bundle: true,
	treeShaking: true,
	metafile: isDevelopment,
	logLevel: "info",
	outdir: "dist/",
});
if (isDevelopment) {
	await writeFile("metafile.json", JSON.stringify(builder.metafile));
}

await copyFile("dist/uv.bundle.js", "public/uv/uv.bundle.js");
await copyFile("dist/uv.bundle.js.map", "public/uv/uv.bundle.js.map");
await copyFile("dist/uv.client.js", "public/uv/uv.client.js");
await copyFile("dist/uv.client.js.map", "public/uv/uv.client.js.map");
await copyFile("dist/uv.handler.js", "public/uv/uv.handler.js");
await copyFile("dist/uv.handler.js.map", "public/uv/uv.handler.js.map");
await copyFile("dist/uv.sw.js", "public/uv/uv.sw.js");
