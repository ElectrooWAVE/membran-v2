package com.realitycheck.app;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Calendar;
import java.util.List;

@CapacitorPlugin(name = "UsageStats")
public class UsageStatsPlugin extends Plugin {

    @PluginMethod()
    public void getDailyUsage(PluginCall call) {
        Context context = getContext();

        // Check if we have usage access permission
        if (!hasUsagePermission(context)) {
            call.reject("PERMISSION_DENIED", "Usage access permission is not granted");
            return;
        }

        UsageStatsManager usageStatsManager =
                (UsageStatsManager) context.getSystemService(Context.USAGE_STATS_SERVICE);

        if (usageStatsManager == null) {
            call.reject("UNAVAILABLE", "UsageStatsManager is not available on this device");
            return;
        }

        // Query from (now - 24h) to now
        Calendar calendar = Calendar.getInstance();
        long endTime = calendar.getTimeInMillis();
        calendar.add(Calendar.DAY_OF_YEAR, -1);
        long startTime = calendar.getTimeInMillis();

        List<UsageStats> usageStatsList = usageStatsManager.queryUsageStatistics(
                UsageStatsManager.INTERVAL_DAILY, startTime, endTime);

        if (usageStatsList == null || usageStatsList.isEmpty()) {
            call.reject("PERMISSION_DENIED", "No usage data available. Permission may not be granted.");
            return;
        }

        JSArray results = new JSArray();

        for (UsageStats stats : usageStatsList) {
            long foregroundTime = stats.getTotalTimeInForeground();

            // Only include apps that were actually used
            if (foregroundTime > 0) {
                JSObject entry = new JSObject();
                entry.put("package", stats.getPackageName());
                entry.put("foregroundTimeMs", foregroundTime);
                results.put(entry);
            }
        }

        JSObject response = new JSObject();
        response.put("apps", results);
        call.resolve(response);
    }

    @PluginMethod()
    public void requestPermission(PluginCall call) {
        Context context = getContext();

        if (hasUsagePermission(context)) {
            call.resolve(new JSObject().put("granted", true));
            return;
        }

        try {
            Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve(new JSObject().put("granted", false).put("opened", true));
        } catch (Exception e) {
            call.reject("SETTINGS_ERROR", "Could not open usage access settings: " + e.getMessage());
        }
    }

    private boolean hasUsagePermission(Context context) {
        AppOpsManager appOpsManager = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
        if (appOpsManager == null) return false;

        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOpsManager.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    android.os.Process.myUid(),
                    context.getPackageName());
        } else {
            mode = appOpsManager.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    android.os.Process.myUid(),
                    context.getPackageName());
        }

        return mode == AppOpsManager.MODE_ALLOWED;
    }
}
