package app.interleaf.reader;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public final class UpdateResult extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (!"app.interleaf.reader.UPDATE_RESULT".equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // A background app cannot reliably launch a confirmation screen.
            // Release the session and let the user open the installer in Settings.
            try {
                context.getPackageManager().getPackageInstaller().abandonSession(
                    intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
            } catch (RuntimeException ignored) {}
        }
        if (status == PackageInstaller.STATUS_SUCCESS) AppUpdates.clear(context);
    }
}
