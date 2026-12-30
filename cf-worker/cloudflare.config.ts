import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "dalin-solar-live-sync",
		compatibilityDate: "2026-12-21",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			AGRIKIT_FIELD_ID: bindings.text("1529"),
			SEPV_HID: bindings.text("2799"),
			PM_SEPV_HID: bindings.text("289"),
			B1_PRO_BASE_URL: bindings.text("https://agri.webduino.cc/QNJYgbxK"),
			CTRL_PRO_BASE_URL: bindings.text("https://agri.webduino.cc/VNyvRyXW"),
			AGRIKIT_EMAIL: bindings.secret(),
			AGRIKIT_PASSWORD: bindings.secret(),
			PRO_USERNAME: bindings.secret(),
			PRO_PASSWORD: bindings.secret(),
			SEPV_USERNAME: bindings.secret(),
			SEPV_PASSWORD: bindings.secret(),
			PM_SEPV_USERNAME: bindings.secret(),
			PM_SEPV_PASSWORD: bindings.secret(),
		},
	},
});
