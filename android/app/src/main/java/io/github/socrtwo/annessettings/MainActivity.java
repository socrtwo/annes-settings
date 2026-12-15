package io.github.socrtwo.annessettings;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SettingsPlugin.class);
        super.onCreate(savedInstanceState);
        SettingsPlugin.pendingView = getIntent().getStringExtra("annesView");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String view = intent.getStringExtra("annesView");
        if (view != null) SettingsPlugin.openView(view);
    }
}
