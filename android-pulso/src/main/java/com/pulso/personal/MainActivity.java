package com.pulso.personal;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.widget.*;
import android.view.Gravity;
import android.view.View;
import org.json.*;
import java.lang.ref.WeakReference;

public class MainActivity extends Activity {
 static final String ORIGIN="https://estructura2500-ship-it.github.io";
 static final String PATH="/Mi-Ecosistema/ecosistema-personal/apps/pulso/index.html";
 static final String URL=ORIGIN+PATH;
 static WeakReference<MainActivity> current=new WeakReference<>(null);
 static final String OVERLAY_TOKEN=java.util.UUID.randomUUID().toString();
 static JSONObject state;
 static long stateAt=0;
 WebView web;
 LinearLayout layout,bar;
 Button floating,update;
 View divider;
 int paintedSky=-1;
 String appearance="auto";
 UpdateManager updates;
 Handler handler=new Handler(Looper.getMainLooper());
 boolean resumed=false, ready=false, requestedOverlay=false;
 boolean clockCommandPending=false;
 String commandToken="",planToken="";
 static String clockFeedback="";
 static long clockFeedbackAt=0;
 private boolean trusted(String url){
  try{Uri u=Uri.parse(url);return "https".equals(u.getScheme())&&"estructura2500-ship-it.github.io".equals(u.getHost())&&u.getPort()==-1&&PATH.equals(u.getPath());}catch(Exception e){return false;}
 }
 @Override public void onCreate(Bundle b){
  super.onCreate(b); current=new WeakReference<>(this);
  appearance=getSharedPreferences("appearance",MODE_PRIVATE).getString("mode","auto");
  layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);layout.setBackgroundColor(PulsoSkin.BG);
  getWindow().setStatusBarColor(PulsoSkin.BG);
  getWindow().setNavigationBarColor(PulsoSkin.BG);
  getWindow().getDecorView().setSystemUiVisibility(0);
  // Agenda and navigation are shared with the web; this row is only for Android controls.
  bar=new LinearLayout(this);bar.setOrientation(LinearLayout.HORIZONTAL);bar.setGravity(Gravity.CENTER_VERTICAL);
  bar.setPadding(PulsoSkin.dp(this,12),PulsoSkin.dp(this,5),PulsoSkin.dp(this,12),PulsoSkin.dp(this,5));
  bar.setBackgroundColor(PulsoSkin.BG);
  floating=PulsoSkin.button(this,"Relojes flotantes",12,PulsoSkin.BLUE,PulsoSkin.BLUE_SURFACE,PulsoSkin.BLUE_STROKE);
  update=PulsoSkin.button(this,"Actualizar app",12,PulsoSkin.MUTED,PulsoSkin.PANEL,PulsoSkin.STROKE);
  floating.setContentDescription("Activar o cerrar los relojes flotantes de Android");
  update.setContentDescription("Buscar actualizaciones de PULSO");
  LinearLayout.LayoutParams primary=new LinearLayout.LayoutParams(0,-2,1);
  primary.rightMargin=PulsoSkin.dp(this,8);
  bar.addView(floating,primary);
  bar.addView(update,new LinearLayout.LayoutParams(0,-2,1));
  layout.addView(bar);
  divider=new View(this);divider.setBackgroundColor(PulsoSkin.STROKE);
  layout.addView(divider,new LinearLayout.LayoutParams(-1,PulsoSkin.dp(this,1)));
  web=new WebView(this);web.setBackgroundColor(PulsoSkin.BG);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);paintAppearance();
  WebSettings ws=web.getSettings();ws.setJavaScriptEnabled(true);ws.setDomStorageEnabled(true);ws.setAllowFileAccess(false);ws.setAllowContentAccess(false);ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onJsPrompt(WebView v,String url,String message,String value,JsPromptResult result){
    if(message==null||!message.startsWith("PULSO_PLAN_V1:"))return super.onJsPrompt(v,url,message,value,result);
    if(planToken.isEmpty()||!("PULSO_PLAN_V1:"+planToken).equals(message)){result.cancel();return true;}
    if(!ready||!trusted(v.getUrl())||value==null){result.cancel();return true;}
    if("permissions".equals(value))handler.post(()->alarmPermissions());
    else if("dismiss".equals(value))stopService(new Intent(MainActivity.this,PlanSound.class));
    else if(value.startsWith("[")){
     PlanAlarm.schedule(MainActivity.this,value,false);
     if("[]".equals(value))stopService(new Intent(MainActivity.this,PlanSound.class));
    }
    result.confirm("ok");return true;
   }
  });
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
    if(!req.isForMainFrame())return false;
    Uri target=req.getUrl();
    if(trusted(target.toString()))return false;
    String currentUrl=v.getUrl();
    if(req.hasGesture() && trusted(currentUrl) && "agenda".equals(Uri.parse(currentUrl).getQueryParameter("view"))
       && ("https".equals(target.getScheme()) || "http".equals(target.getScheme())) && target.getHost()!=null){
     try{startActivity(new Intent(Intent.ACTION_VIEW,target).addCategory(Intent.CATEGORY_BROWSABLE));}
     catch(RuntimeException e){feedback("No se pudo abrir el enlace en el navegador.");}
    }
    return true;
   }
   @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){ready=false;stateAt=0;}
   @Override public void onPageFinished(WebView v,String url){if(!trusted(url))return;planToken=java.util.UUID.randomUUID().toString();ready=true;alarmStatus();installListener();consumeIntent(getIntent());}
  });
  floating.setOnClickListener(v->overlay());
  updates=new UpdateManager(this);update.setOnClickListener(v->updates.check(true));update.setOnLongClickListener(v->{updates.installationHelp();return true;});
  web.loadUrl(URL+"?view=plan");handler.post(poll);
 }
 void paintAppearance(){
  if(state!=null&&!state.optBoolean("locked")&&state.has("skyMode")){
   String mode=state.optString("skyMode","auto");
   if(!mode.equals(appearance)){
    appearance=mode;getSharedPreferences("appearance",MODE_PRIVATE).edit().putString("mode",mode).apply();
   }
  }
  int sky=PulsoSkin.currentSky(appearance);
  if(sky==paintedSky)return;
  paintedSky=sky;
  int bg=PulsoSkin.color(sky,PulsoSkin.BG),edge=PulsoSkin.color(sky,PulsoSkin.STROKE);
  layout.setBackgroundColor(bg);bar.setBackgroundColor(bg);web.setBackgroundColor(bg);divider.setBackgroundColor(edge);
  getWindow().setStatusBarColor(bg);getWindow().setNavigationBarColor(bg);
  int flags=getWindow().getDecorView().getSystemUiVisibility();
  int light=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
  getWindow().getDecorView().setSystemUiVisibility(sky==0?flags|light:flags&~light);
  PulsoSkin.paintButton(this,floating,PulsoSkin.color(sky,PulsoSkin.BLUE),PulsoSkin.color(sky,PulsoSkin.BLUE_SURFACE),PulsoSkin.color(sky,PulsoSkin.BLUE_STROKE));
  PulsoSkin.paintButton(this,update,PulsoSkin.color(sky,PulsoSkin.MUTED),PulsoSkin.color(sky,PulsoSkin.PANEL),edge);
 }
 void alarmStatus(){
  if(!ready||!trusted(web.getUrl()))return;
  boolean exact=PlanAlarm.exact(this),alerts=PlanAlarm.notifications(this);
  web.evaluateJavascript("window.PulsoAlarmsAndroid?.("+exact+","+alerts+","+JSONObject.quote(PlanSound.current)+","+JSONObject.quote(planToken)+")",null);
 }
 void alarmPermissions(){
  if(!resumed||!ready||!trusted(web.getUrl()))return;
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED&&!getPreferences(MODE_PRIVATE).getBoolean("askedPlan",false)){
   getPreferences(MODE_PRIVATE).edit().putBoolean("askedPlan",true).apply();
   requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},84);return;
  }
  try{
   if(!PlanAlarm.notifications(this)){
    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));
   }else if(!PlanAlarm.exact(this)){
    startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));
   }
  }catch(RuntimeException e){feedback("Abre Ajustes de Android y permite las alarmas y notificaciones de PULSO.");}
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
  super.onRequestPermissionsResult(code,permissions,results);
  if(code==84)alarmStatus();
 }
 void navigate(String view){if(!ready||(updates!=null&&updates.isRequired())||(state!=null&&state.optBoolean("locked",false)))return;web.evaluateJavascript("(function(){const b=document.querySelector('[data-page="+JSONObject.quote(view)+"]');if(b)b.click();else location.href="+JSONObject.quote(URL+"?view="+view)+";})()",null);}
 void installListener(){if(!ready||!trusted(web.getUrl()))return;
  web.evaluateJavascript("(function(){if(!window.__pulsoNativeListening){window.__pulsoNativeListening=true;window.addEventListener('message',e=>{if(e.source===window&&e.origin===location.origin&&e.data?.source==='PULSO_APP_TIMER_V2')window.__pulsoNativeState=e.data.state;});}window.postMessage({source:'PULSO_FLOAT_EXTENSION_V2',action:'request-state'},location.origin);})()",null);
 }
 Runnable poll=new Runnable(){public void run(){
  paintAppearance();
  if(ready&&trusted(web.getUrl())&&(resumed||ClockService.running)&&(updates==null||!updates.isRequired())&&!clockCommandPending){
   alarmStatus();installListener();
   web.evaluateJavascript("JSON.stringify(window.__pulsoNativeState||null)",raw->{try{Object x=new JSONTokener(raw).nextValue();if(x instanceof String){Object y=new JSONTokener((String)x).nextValue();if(y instanceof JSONObject){state=(JSONObject)y;paintAppearance();stateAt=SystemClock.elapsedRealtime();if(state.optBoolean("locked",false)&&ClockService.running)stopService(new Intent(MainActivity.this,ClockService.class));consumeIntent(getIntent());}}}catch(Exception ignored){}});

  }
  handler.postDelayed(this,1000);
 }};
 void overlay(){
  if(updates!=null&&updates.isRequired())return;
  if(state==null||state.optBoolean("locked",false)||!ready||SystemClock.elapsedRealtime()-stateAt>7000){Toast.makeText(this,"Inicia sesión en PULSO y espera a que cargue la agenda.",Toast.LENGTH_SHORT).show();return;}
  if(ClockService.running){stopService(new Intent(this,ClockService.class));return;}
  if(!Settings.canDrawOverlays(this)){requestedOverlay=true;startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));return;}
  startOverlay();
 }
 void startOverlay(){if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},30);}startForegroundService(new Intent(this,ClockService.class));}
 @Override protected void onResume(){super.onResume();resumed=true;paintAppearance();if(updates!=null)updates.resume();if(web!=null){web.onResume();alarmStatus();if(ready)web.evaluateJavascript("window.EcosistemaCloud?.sync()",null);}if(requestedOverlay){requestedOverlay=false;if(Settings.canDrawOverlays(this)&&(updates==null||!updates.isRequired())&&state!=null&&!state.optBoolean("locked",false))startOverlay();}}
 @Override protected void onPause(){resumed=false;super.onPause();}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==81&&updates!=null)updates.installerReturned(result);}
 @Override protected void onDestroy(){handler.removeCallbacksAndMessages(null);if(current.get()==this){current.clear();stateAt=0;}if(web!=null)web.destroy();super.onDestroy();}
 @Override protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);consumeIntent(i);}
 void consumeIntent(Intent i){if((updates!=null&&updates.isRequired())||(state!=null&&state.optBoolean("locked",false))||!ready||i==null||!OVERLAY_TOKEN.equals(i.getStringExtra("overlayToken")))return;String action=i.getStringExtra("action"),kind=i.getStringExtra("kind");if(action!=null){if(("finish-session".equals(action)||"restart-session".equals(action)||"discard-session".equals(action))&&!send(action,kind,0))return;i.removeExtra("action");i.removeExtra("kind");if("open-task".equals(action))navigate("plan");}}
 void feedback(String message){clockFeedback=message;clockFeedbackAt=SystemClock.elapsedRealtime();if(!message.isEmpty())Toast.makeText(this,message,Toast.LENGTH_SHORT).show();}
 boolean send(String action,String kind,int minutes){
  if((updates!=null&&updates.isRequired())||state==null||state.optBoolean("locked",false)||!ready||!trusted(web.getUrl()))return false;
  if(clockCommandPending){feedback("Espera la respuesta del reloj.");return true;}
  try{
   String token=java.util.UUID.randomUUID().toString();
   JSONObject cmd=new JSONObject().put("source","PULSO_FLOAT_EXTENSION_V2").put("action",action).put("kind",kind).put("minutes",minutes).put("requestId",token);
   commandToken=token;clockCommandPending=true;feedback("");
   web.evaluateJavascript("(function(){if(typeof window.PulsoClockCommand!=='function')return {ok:false,error:'Actualiza la página de PULSO.'};return window.PulsoClockCommand("+cmd.toString()+");})()",raw->{
    if(!token.equals(commandToken))return;
    commandToken="";clockCommandPending=false;
    try{JSONObject reply=new JSONObject(raw);if(!reply.optBoolean("ok"))feedback(reply.optString("error","No se confirmó el cambio."));else {feedback("");installListener();}}
    catch(Exception e){feedback("No se confirmó el cambio. Abre PULSO y comprueba el reloj.");}
   });
   handler.postDelayed(()->{if(token.equals(commandToken)){commandToken="";clockCommandPending=false;feedback("Sin confirmación. Abre PULSO y comprueba el reloj antes de repetir.");}},12000);
   return true;
  }catch(Exception e){clockCommandPending=false;commandToken="";return false;}
 }
 boolean step(JSONObject task,JSONObject step,boolean done){if((updates!=null&&updates.isRequired())||state==null||state.optBoolean("locked",false)||!ready||!trusted(web.getUrl())||SystemClock.elapsedRealtime()-stateAt>7000)return false;try{
  JSONObject cmd=new JSONObject().put("source","PULSO_FLOAT_EXTENSION_V2").put("action","update-task-step").put("id",task.getString("id")).put("date",task.getString("date")).put("stepId",step.getString("id")).put("done",done).put("requestId",java.util.UUID.randomUUID().toString());
  web.evaluateJavascript("window.postMessage("+cmd.toString()+",location.origin)",null);return true;
 }catch(Exception e){return false;}}
}
