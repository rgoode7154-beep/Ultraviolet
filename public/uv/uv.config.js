/*global Ultraviolet*/
const configScriptUrl =
	typeof document !== "undefined" && document.currentScript
		? document.currentScript.src
		: self.location.href;
const configAssetPath = (path) => new URL(path, configScriptUrl).pathname;

self.__uv$config = {
	prefix: configAssetPath("./service/"),
	encodeUrl: Ultraviolet.codec.xor.encode,
	decodeUrl: Ultraviolet.codec.xor.decode,
	handler: configAssetPath("./uv.handler.js"),
	client: configAssetPath("./uv.client.js"),
	bundle: configAssetPath("./uv.bundle.js"),
	config: configAssetPath("./uv.config.js"),
	sw: configAssetPath("./uv.sw.js"),
};
