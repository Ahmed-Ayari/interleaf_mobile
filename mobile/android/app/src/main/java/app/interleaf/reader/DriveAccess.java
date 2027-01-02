package app.interleaf.reader;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

@CapacitorPlugin(name="DriveAccess")
public class DriveAccess extends Plugin {
    private PluginCall pending;
    private ActivityResultLauncher<IntentSenderRequest> prompt;

    @Override public void load() {
        prompt = getBridge().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            if (pending == null) return;
            try {
                finish(Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));
            } catch (Exception e) { fail(); }
        });
    }

    private void fail() {
        if (pending != null) pending.reject("Drive authorization unavailable");
        pending = null;
    }

    private void finish(AuthorizationResult result) {
        if (result.getAccessToken() == null) { fail(); return; }
        JSObject response = new JSObject();
        response.put("token", result.getAccessToken());
        pending.resolve(response);
        pending = null;
    }

    @PluginMethod public void authorize(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (pending != null) { call.reject("Busy"); return; }
            if (call.getBoolean("wifiOnly", false)) {
                android.net.ConnectivityManager manager = getContext().getSystemService(android.net.ConnectivityManager.class);
                android.net.NetworkCapabilities caps = manager.getNetworkCapabilities(manager.getActiveNetwork());
                if (caps == null || !caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)) {
                    call.reject("wifi");
                    return;
                }
            }
            pending = call;
            AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(
                Collections.singletonList(new Scope("https://www.googleapis.com/auth/drive.appdata"))).build();
            Identity.getAuthorizationClient(getActivity()).authorize(request)
                .addOnSuccessListener(result -> {
                    if (result.hasResolution()) {
                        if (call.getBoolean("silent", false)) { fail(); return; }
                        try { prompt.launch(new IntentSenderRequest.Builder(result.getPendingIntent()).build()); }
                        catch (Exception e) { fail(); }
                    } else finish(result);
                }).addOnFailureListener(error -> fail());
        });
    }
}
