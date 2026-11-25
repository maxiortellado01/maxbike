package app.pedalsur.odometro;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VectorMapPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
