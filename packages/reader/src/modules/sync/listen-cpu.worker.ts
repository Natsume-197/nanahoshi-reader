import * as runtime from "onnxruntime-web/wasm";
import { serveEngine } from "./engine-worker";

serveEngine(runtime, "wasm");
