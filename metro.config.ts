import { getDefaultConfig } from "expo/metro-config";
import { withNativeWind } from "nativewind/metro";

const config = getDefaultConfig(__dirname);

// NativeWind's typings mark an internal option as required; only `input` is needed.
type NativeWindOptions = NonNullable<Parameters<typeof withNativeWind>[1]>;

export default withNativeWind(config, { input: "./src/theme/global.css" } as NativeWindOptions);
