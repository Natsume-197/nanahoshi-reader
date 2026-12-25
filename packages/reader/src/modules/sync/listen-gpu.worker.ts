import * as runtime from "onnxruntime-web/webgpu";
import { serveEngine } from "./engine-worker";

serveEngine(runtime, "webgpu");
