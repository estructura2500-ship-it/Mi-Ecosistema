package co.ecosistema.orbita;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.regex.*;
import java.io.*;
import org.json.*;

public class MainActivity extends Activity {
    private static final String HOME="https://estructura2500-ship-it.github.io/Mi-Ecosistema/ecosistema-personal/apps/orbita/";
    private FrameLayout root;
    private WebView library, focus;
    private LinearLayout controls;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback exit;
    private String filter;
    private long deadline;
    private ValueCallback<Uri[]> picker;
    private boolean ready;
    private String pendingExport;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setOnApplyWindowInsetsListener((view,insets)->{
            view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(root);
        library = browser();
        root.addView(library);
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(getAssets().open("focus.js")))) {
            StringBuilder script = new StringBuilder("window.orbitaNativeFocus=true;\n");
            String line;
            while ((line=reader.readLine())!=null) script.append(line).append('\n');
            filter=script.toString();
        } catch(IOException ex) { finish(); return; }
        library.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri u=request.getUrl();
                if (u.toString().split("[?#]",2)[0].equals(HOME)) return false;
                if ("orbita".equals(u.getScheme()) && "link-settings".equals(u.getHost()) && request.hasGesture() && view.getUrl()!=null && view.getUrl().startsWith(HOME)) {
                    openLinkSettings();
                } else if ("orbita".equals(u.getScheme()) && "export".equals(u.getHost()) && request.hasGesture() && view.getUrl().startsWith(HOME)) {
                    library.evaluateJavascript("localStorage.getItem('orbita-data-v1') || ''",encoded->{
                        try {
                            pendingExport=new JSONArray("["+encoded+"]").getString(0);
                            if(pendingExport.isEmpty()){Toast.makeText(MainActivity.this,"Biblioteca vacía",Toast.LENGTH_SHORT).show();return;}
                            Intent create=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json");
                            create.addCategory(Intent.CATEGORY_OPENABLE);
                            create.putExtra(Intent.EXTRA_TITLE,"ORBITA_respaldo.json");
                            startActivityForResult(create,4);
                        }catch(JSONException ignored){}
                    });
                } else if ("orbita".equals(u.getScheme()) && "focus".equals(u.getHost()) && view.getUrl().startsWith(HOME)) {
                    String url=u.getQueryParameter("url");
                    if(url!=null && allowed(Uri.parse(url))) {
                        String limit=u.getQueryParameter("seconds");
                        long seconds=limit!=null && limit.matches("[0-9]{1,5}")?Long.parseLong(limit):0;
                        openFocus(url,seconds);
                    } else send("blocked",0);
                } else if(request.hasGesture() && "https".equals(u.getScheme())) {
                    try {
                        Intent browser=new Intent(Intent.ACTION_VIEW,u);
                        browser.setSelector(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_APP_BROWSER));
                        startActivity(browser);
                    } catch(ActivityNotFoundException ignored){}
                }
                return true;
            }
            @Override public void onPageFinished(WebView v,String url) {
                if (url.startsWith(HOME)) v.evaluateJavascript("window.orbitaAndroid=true",null);
            }
        });
        receive(getIntent());
    }

    private WebView browser() {
        WebView view=new WebView(this);
        view.setBackgroundColor(Color.BLACK);
        WebSettings prefs=view.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setUserAgentString(prefs.getUserAgentString()+" OrbitaAndroid/2");
        view.setWebChromeClient(new WebChromeClient(){
            @Override public void onShowCustomView(View v, CustomViewCallback cb) {
                if(fullscreen!=null || (view==focus && !ready)) {cb.onCustomViewHidden();return;}
                fullscreen=v;exit=cb;root.addView(v);
            }
            @Override public void onHideCustomView(){leaveFull();}
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p) {
                if(v!=library)return false;
                if(picker!=null)picker.onReceiveValue(null);
                picker=cb;
                startActivityForResult(p.createIntent(),3);
                return true;
            }
        });
        return view;
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==4 && result==RESULT_OK && data!=null && pendingExport!=null){
            try(OutputStream stream=getContentResolver().openOutputStream(data.getData())){
                if(stream==null)throw new IOException();
                stream.write(pendingExport.getBytes("UTF-8"));
                Toast.makeText(this,"Respaldo guardado",Toast.LENGTH_SHORT).show();
            }catch(IOException ex){Toast.makeText(this,"Error al guardar",Toast.LENGTH_SHORT).show();}
            pendingExport=null;
        }
        if(code==3 && picker!=null){
            picker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));
            picker=null;
        }
    }
    private void leaveFull(){
        if(fullscreen==null)return;
        root.removeView(fullscreen);fullscreen=null;exit.onCustomViewHidden();
    }
    @Override public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if(Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_VIEW.equals(intent.getAction())){setIntent(intent);receive(intent);}
    }
    private void openLinkSettings(){
        Uri app=Uri.parse("package:"+getPackageName());
        try{
            startActivity(new Intent("android.settings.APP_OPEN_BY_DEFAULT_SETTINGS",app));
        }catch(ActivityNotFoundException ex){
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,app));
        }
    }
    private boolean supportedLink(Uri url){
        if(url==null || url.getUserInfo()!=null)return false;
        String scheme=url.getScheme(),host=url.getHost();
        return ("https".equals(scheme)||"http".equals(scheme)) &&
            ("tiktok.com".equals(host)||"www.tiktok.com".equals(host)||"m.tiktok.com".equals(host)||"vt.tiktok.com".equals(host)||"vm.tiktok.com".equals(host)||"instagram.com".equals(host)||"www.instagram.com".equals(host)||"m.instagram.com".equals(host)||"facebook.com".equals(host)||"www.facebook.com".equals(host)||"m.facebook.com".equals(host)||"web.facebook.com".equals(host)||"fb.watch".equals(host)||"youtube.com".equals(host)||"www.youtube.com".equals(host)||"m.youtube.com".equals(host)||"music.youtube.com".equals(host)||"youtu.be".equals(host)) &&
            (url.getPort()==-1 || url.getPort()==443 && "https".equals(scheme) || url.getPort()==80 && "http".equals(scheme));
    }
    private void receive(Intent intent){
        String link="";
        if(Intent.ACTION_SEND.equals(intent.getAction())){
            Matcher match=Pattern.compile("https?://[^\\s<>]+").matcher(String.valueOf(intent.getCharSequenceExtra(Intent.EXTRA_TEXT)));
            if(match.find())link="#capture="+Uri.encode(match.group());
        }
        if(Intent.ACTION_VIEW.equals(intent.getAction())){
            Uri incoming=intent.getData();
            if(!supportedLink(incoming)){
                Toast.makeText(this,"Este enlace no está admitido",Toast.LENGTH_SHORT).show();
                return;
            }
            if("http".equals(incoming.getScheme()))incoming=incoming.buildUpon().scheme("https").authority(incoming.getHost()).build();
            link="#open="+Uri.encode(incoming.toString());
        }
        leaveFull();
        closeFocus("closed",0);
        if(!link.isEmpty() && library.getUrl()!=null && library.getUrl().startsWith(HOME)){
            library.evaluateJavascript("location.hash="+JSONObject.quote(link),null);
        } else library.loadUrl(HOME+link);
    }
    private String platform(String path){
        String host=Uri.parse(path==null?"":path).getHost();
        return host==null?"":host.replaceFirst("^.*\\.([a-z]+\\.[a-z]+)$","$1");
    }
    private boolean allowed(Uri u){
        return "https".equals(u.getScheme()) && u.getHost()!=null && u.getHost().matches("([a-z0-9-]+\\.)*(youtube\\.com|youtu\\.be|instagram\\.com|tiktok\\.com|vimeo\\.com|facebook\\.com|fb\\.watch)");
    }
    private void send(String event,double seconds){
        library.evaluateJavascript("window.orbitaReceive?.('"+event+"',"+seconds+")",null);
    }
    private void openFocus(String url,long seconds){
        if(focus!=null)return;
        ready=false;
        deadline=seconds>0 ? SystemClock.elapsedRealtime()+seconds*1000 : Long.MAX_VALUE;
        WebView view=browser();
        focus=view;
        root.addView(view);
        view.setAlpha(0);
        library.setVisibility(View.INVISIBLE);
        controls=new LinearLayout(this);
        controls.setBackgroundColor(Color.BLACK);
        Button back=new Button(this),pip=new Button(this);
        back.setText("×  Volver a ÓRBITA");
        back.setOnClickListener(v->closeFocus("closed",0));
        controls.addView(back);
        pip.setText("Flotante");
        pip.setOnClickListener(v->{
            if(ready && getPackageManager().hasSystemFeature("android.software.picture_in_picture")){
                enterPictureInPictureMode(new PictureInPictureParams.Builder().build());
            }
        });
        controls.addView(pip);
        root.addView(controls,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
        controls.post(()->{if(view==focus)((FrameLayout.LayoutParams)view.getLayoutParams()).topMargin=controls.getHeight();view.requestLayout();});
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                if(!r.isForMainFrame())return false;
                return ready || !allowed(r.getUrl()) || !platform(v.getUrl()).equals(platform(r.getUrl().toString()));
            }
            @Override public void onPageStarted(WebView v,String path,android.graphics.Bitmap icon){
                v.setAlpha(0);
                if(v==focus && (ready || !allowed(Uri.parse(path))))closeFocus("blocked",0);
            }
            @Override public void onPageFinished(WebView v,String path){
                if(v==focus && allowed(Uri.parse(path)))v.evaluateJavascript(filter,null);
            }
        });
        view.loadUrl(url);
        long started=SystemClock.elapsedRealtime();
        root.postDelayed(new Runnable(){
            public void run(){
                if(view!=focus)return;
                long now=SystemClock.elapsedRealtime();
                if(now>=deadline || (!ready && now-started>22000)){closeFocus("blocked",0);return;}
                view.evaluateJavascript("window.orbitaFocusResult||null",value->{
                    if(view!=focus)return;
                    try{
                        JSONObject result=new JSONObject(value);
                        String event=result.getString("event");
                        double pos=result.optDouble("time",0);
                        if(event.equals("ready") || event.equals("playing")){
                            if(!ready)view.postVisualStateCallback(1,new WebView.VisualStateCallback(){
                                public void onComplete(long id){if(view==focus)view.setAlpha(1);}
                            });
                            ready=true;send(event,pos);
                        }else closeFocus(event.equals("ended")?"ended":"blocked",pos);
                    }catch(JSONException ignored){if(ready)closeFocus("blocked",0);}
                });
                root.postDelayed(this,500);
            }
        },400);
    }
    @Override public void onPictureInPictureModeChanged(boolean pip,Configuration config){
        super.onPictureInPictureModeChanged(pip,config);
        if(controls!=null)controls.setVisibility(pip?View.GONE:View.VISIBLE);
    }
    private void closeFocus(String event,double time){
        if(focus==null)return;
        leaveFull();
        WebView old=focus;focus=null;
        root.removeView(old);root.removeView(controls);controls=null;
        old.destroy();library.setVisibility(View.VISIBLE);send(event,time);
    }
    @Override public void onBackPressed(){
        if(fullscreen!=null)leaveFull();
        else if(focus!=null)closeFocus("closed",0);
        else library.evaluateJavascript("window.orbitaBack?.()||false",result->{if(!"true".equals(result))moveTaskToBack(true);});
    }
    @Override protected void onPause(){super.onPause();if(!isInPictureInPictureMode()){library.onPause();if(focus!=null)focus.onPause();}}
    @Override protected void onResume(){super.onResume();library.onResume();if(focus!=null)focus.onResume();}
}
