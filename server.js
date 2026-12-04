import { createServer } from "node:http";
import { resolve } from "node:path";
import express from "express";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const root = import.meta.dirname;
const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT || 3000);

wisp.options.allow_private_ips = false;
wisp.options.allow_loopback_ips = false;
wisp.options.allow_direct_ip = false;
wisp.options.allow_udp_streams = false;

app.get("/healthz", (_request, response) => response.json({ status: "ok" }));

app.use((request, response, next) => {
	if (request.path.endsWith("/sw.js")) {
		response.setHeader("Service-Worker-Allowed", "/");
	}
	next();
});

app.use("/uv", express.static(resolve(root, "web-dist/uv")));
app.use("/uv", express.static(resolve(root, "dist")));
app.use(
	"/scramjet",
	express.static(resolve(root, "node_modules/@mercuryworkshop/scramjet/dist"))
);
app.use(
	"/controller",
	express.static(
		resolve(root, "node_modules/@mercuryworkshop/scramjet-controller/dist")
	)
);
app.use(
	"/epoxy",
	express.static(resolve(root, "node_modules/@mercuryworkshop/epoxy-transport/dist"))
);
app.use(
	"/libcurl",
	express.static(resolve(root, "node_modules/@mercuryworkshop/libcurl-transport/dist"))
);
app.use(
	"/bare-mux",
	express.static(resolve(root, "node_modules/@mercuryworkshop/bare-mux/dist"))
);
app.use(
	"/assets",
	express.static(resolve(root, "node_modules/@mercuryworkshop/epoxy-tls/full"))
);
app.use(express.static(resolve(root, "web-dist")));

app.use((request, response, next) => {
	if (request.method === "GET" && request.accepts("html")) {
		response.sendFile(resolve(root, "web-dist/index.html"), (error) => {
			if (error) next(error);
		});
		return;
	}
	next();
});

httpServer.on("upgrade", (request, socket, head) => {
	if (request.url?.startsWith("/wisp/")) {
		wisp.routeRequest(request, socket, head);
		return;
	}
	socket.destroy();
});

httpServer.listen(port, "127.0.0.1", () => {
	console.log(`Ionium is ready at http://127.0.0.1:${port}`);
});