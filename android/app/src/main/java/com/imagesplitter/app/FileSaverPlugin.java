package com.imagesplitter.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

/** 시스템 "다른 이름으로 저장" 창(ACTION_CREATE_DOCUMENT) — 폴더 이동·새 폴더 만들기 지원. open → write(조각들) → close */
@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {
    private OutputStream out;

    @PluginMethod
    public void open(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "application/octet-stream"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "image.png"));
        startActivityForResult(call, i, "openResult");
    }

    @ActivityCallback
    private void openResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        try {
            Uri uri = result.getData().getData();
            out = getContext().getContentResolver().openOutputStream(uri, "wt");
            r.put("saved", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("파일을 열 수 없습니다: " + e.getMessage());
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        try {
            out.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("쓰기 실패: " + e.getMessage());
        }
    }

    @PluginMethod
    public void close(PluginCall call) {
        try {
            if (out != null) { out.flush(); out.close(); }
        } catch (Exception ignored) {
        } finally {
            out = null;
            call.resolve();
        }
    }
}
