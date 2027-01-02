package app.interleaf.reader;

import android.graphics.drawable.Drawable;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ReaderSurface")
public class ReaderSurface extends Plugin {
    private Drawable previous;
    private boolean active;
    @PluginMethod public void theme(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            android.view.Window window = getActivity().getWindow();
            boolean dark = call.getBoolean("dark", false);
            int color = dark ? android.graphics.Color.BLACK : android.graphics.Color.rgb(248,248,248);
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }
            if (android.os.Build.VERSION.SDK_INT < 35) {
                window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
                window.setNavigationBarColor(android.os.Build.VERSION.SDK_INT < 26 ? android.graphics.Color.BLACK : color);
            }
            View decor = window.getDecorView();
            if (active) previous = new android.graphics.drawable.ColorDrawable(color);
            else decor.setBackgroundColor(color);
            androidx.core.view.WindowInsetsControllerCompat controller = androidx.core.view.WindowCompat.getInsetsController(window, decor);
            controller.setAppearanceLightStatusBars(!dark);
            controller.setAppearanceLightNavigationBars(!dark);
            call.resolve();
        });
    }

    @PluginMethod
    public void longPress(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getBridge().getWebView().performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
            call.resolve();
        });
    }

    @PluginMethod
    public void update(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            boolean reading = call.getBoolean("active", false);
            int awake = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            if (reading && call.getBoolean("awake", false)) getActivity().getWindow().addFlags(awake);
            else getActivity().getWindow().clearFlags(awake);
            getActivity().setRequestedOrientation(reading && call.getBoolean("locked", false)
                ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LOCKED
                : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            View decor = getActivity().getWindow().getDecorView();
            if (call.getBoolean("active", false)) {
                if (!active && decor.getBackground() != null) {
                    Drawable.ConstantState state = decor.getBackground().getConstantState();
                    previous = state == null ? decor.getBackground() : state.newDrawable();
                }
                active = true;
                // Capacitor may pad the decor view around the camera cutout.
                String color = call.getString("pageColor", "");
                if (color.matches("#[0-9a-fA-F]{6}")) {
                    decor.setBackground(new android.graphics.drawable.ColorDrawable(
                        android.graphics.Color.parseColor(color)));
                }
            } else if (active) {
                decor.setBackground(previous);
                previous = null;
                active = false;
            }
            call.resolve();
        });
    }
}
