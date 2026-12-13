package com.pulso.personal;
import android.app.*;
import android.media.*;
import android.net.Uri;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Point;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.Locale;

public class ClockService extends Service{
 // Keep a single overlay window when the theme changes, even during an alarm.
 int sky=-1;
 TextView grip;
 int currentSky(){
  JSONObject state=MainActivity.state;
  String mode=state==null?"auto":state.optString("skyMode","auto");
  if("night".equals(mode))return 2;
  if("afternoon".equals(mode))return 1;
  if("morning".equals(mode))return 0;
  int hour=java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY);
  return hour>=7&&hour<14?0:hour>=14&&hour<20?1:2;
 }
 int color(int base){
  if(sky<=0)return base;
  boolean night=sky==2;
  switch(base){
   case PulsoSkin.BG:return night?0xff120f11:0xff142846;
   case PulsoSkin.PANEL:return night?0xff261f23:0xff243d60;
   case PulsoSkin.PANEL2:return night?0xff392b2b:0xff344d75;
   case PulsoSkin.PANEL3:return night?0xff1b171a:0xff1b3152;
   case PulsoSkin.STROKE:return night?0xff745b52:0xff647da1;
   case PulsoSkin.TEXT:return night?0xfffff4e4:0xfff4f8ff;
   case PulsoSkin.MUTED:return night?0xffdcc5bb:0xffc6dbf5;
   case PulsoSkin.BLUE:return night?0xffffce98:0xffffd69b;
   case PulsoSkin.BLUE_SURFACE:return night?0xff553a2e:0xff574156;
   case PulsoSkin.BLUE_STROKE:return night?0xff9e775d:0xffba8b87;
   case PulsoSkin.GREEN:return night?0xff96e1be:0xff90f1dd;
   case PulsoSkin.GREEN_SURFACE:case 0xffc8f3e8:return night?0xff213a35:0xff224852;
   case PulsoSkin.GREEN_STROKE:return night?0xff537f72:0xff558c90;
   case PulsoSkin.RED:return night?0xffffa7ac:0xffffb9c0;
   case PulsoSkin.RED_SURFACE:return night?0xff512932:0xff593044;
   case PulsoSkin.RED_STROKE:return 0xffb76b7e;
   case 0xff785509:return color(PulsoSkin.BLUE);
   case 0xff183957:return color(PulsoSkin.TEXT);
   case 0xff116853:return color(PulsoSkin.GREEN);
   case 0xff1573a5:return color(PulsoSkin.BLUE);
   case 0xfffff3bf:return color(PulsoSkin.PANEL2);
   case 0xffe8d48b:return color(PulsoSkin.STROKE);
   default:return base;
  }
 }
 Button themedButton(String caption,int size,int ink,int surface,int edge){
  Button b=PulsoSkin.button(this,caption,size,color(ink),color(surface),color(edge));
  b.setTag(new int[]{ink,surface,edge});
  return b;
 }
 void recolor(View view){
  if(view instanceof Button&&view.getTag() instanceof int[]){
   int[] role=(int[])view.getTag();int fill=color(role[1]);
   ((Button)view).setTextColor(color(role[0]));
   view.setBackground(new android.graphics.drawable.RippleDrawable(ColorStateList.valueOf(0x337ba7ff),PulsoSkin.card(this,fill,fill,color(role[2]),12),null));
  }else if(view instanceof TextView&&view.getTag() instanceof Integer){
   ((TextView)view).setTextColor(color((Integer)view.getTag()));
  }else if(view instanceof ViewGroup){
   ViewGroup group=(ViewGroup)view;
   for(int i=0;i<group.getChildCount();i++)recolor(group.getChildAt(i));
  }
 }
 void refreshSky(){
  int next=currentSky();if(sky==next)return;
  sky=next;structure="";
  recolor(panel);
  panel.setBackground(PulsoSkin.card(this,color(PulsoSkin.PANEL),color(PulsoSkin.BG),color(PulsoSkin.BLUE_STROKE),20));
  timerRow.setBackground(PulsoSkin.card(this,color(PulsoSkin.PANEL2),color(PulsoSkin.PANEL3),color(PulsoSkin.BLUE_STROKE),15));
  watchRow.setBackground(PulsoSkin.card(this,color(0xffc8f3e8),color(PulsoSkin.PANEL3),color(PulsoSkin.GREEN_STROKE),15));
  details.setBackground(PulsoSkin.card(this,color(0xffffffff),color(0xfffff3bf),color(0xffe8d48b),19));
  grip.setTextColor(color(PulsoSkin.TEXT));
  timerValue.setTextColor(color(PulsoSkin.TEXT));watchValue.setTextColor(color(PulsoSkin.TEXT));
  timerMode.setTextColor(color(PulsoSkin.BLUE));watchMode.setTextColor(color(PulsoSkin.GREEN));
 }

 static boolean running=false;
 WindowManager wm;WindowManager.LayoutParams lp;LinearLayout panel;
 Handler handler=new Handler(Looper.getMainLooper());
 TextView timerValue,watchValue,timerTitle,watchTitle,timerMode,watchMode,status;
 LinearLayout timerRow,watchRow,details;
 Button pauseTimer,pauseWatch;
 String structure="";boolean expanded=false;
 @Override public IBinder onBind(Intent i){return null;}
 int dp(int n){return PulsoSkin.dp(this,n);}
 @Override public void onCreate(){super.onCreate();
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel("pulso_clocks","Relojes PULSO",NotificationManager.IMPORTANCE_LOW));
  Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent pending=PendingIntent.getActivity(this,1,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  PendingIntent stop=PendingIntent.getService(this,2,new Intent(this,ClockService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  PendingIntent mute=PendingIntent.getService(this,3,new Intent(this,ClockService.class).setAction("mute"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification n=new Notification.Builder(this,"pulso_clocks").setSmallIcon(R.drawable.pulso_icon).setContentTitle("PULSO · Relojes flotantes").setContentText("Toca para abrir PULSO").setContentIntent(pending).setOngoing(true).addAction(new Notification.Action.Builder(null,"Detener alarma",mute).build()).addAction(new Notification.Action.Builder(null,"Cerrar relojes",stop).build()).build();
  startForeground(44,n);running=true;
  if(!Settings.canDrawOverlays(this)){stopSelf();return;}
  wm=getSystemService(WindowManager.class);
  Point screen=new Point();wm.getDefaultDisplay().getSize(screen);
  int width=Math.min(dp(318),Math.max(1,screen.x-dp(16)));
  lp=new WindowManager.LayoutParams(width,WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
  lp.gravity=Gravity.TOP|Gravity.LEFT;lp.x=dp(8);lp.y=dp(84);
  panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);
  panel.setPadding(dp(8),dp(5),dp(8),dp(8));
  panel.setBackground(PulsoSkin.card(this,PulsoSkin.PANEL,PulsoSkin.BG,PulsoSkin.BLUE_STROKE,20));
  panel.setElevation(dp(12));
  LinearLayout head=new LinearLayout(this);head.setGravity(Gravity.CENTER_VERTICAL);
  grip=PulsoSkin.label(this,"⠿  PULSO",13,PulsoSkin.TEXT);
  grip.setGravity(Gravity.CENTER_VERTICAL);grip.setPadding(dp(7),0,0,0);
  grip.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));grip.setLetterSpacing(.1f);
  grip.setMinHeight(dp(48));grip.setContentDescription("PULSO · arrastra para mover los relojes");
  head.addView(grip,new LinearLayout.LayoutParams(0,-2,1));
  grip.setOnTouchListener(new View.OnTouchListener(){
   int x,y;float rx,ry;
   @Override public boolean onTouch(View v,MotionEvent e){
    switch(e.getActionMasked()){
     case MotionEvent.ACTION_DOWN:x=lp.x;y=lp.y;rx=e.getRawX();ry=e.getRawY();return true;
     case MotionEvent.ACTION_MOVE:
      moveTo(x+Math.round(e.getRawX()-rx),y+Math.round(e.getRawY()-ry));return true;
     case MotionEvent.ACTION_UP:v.performClick();return true;
     case MotionEvent.ACTION_CANCEL:return true;
     default:return false;
    }
   }
  });
  topAction(head,control("↗","Abrir PULSO",PulsoSkin.BLUE,PulsoSkin.BLUE_SURFACE,PulsoSkin.BLUE_STROKE,()->open("open-task","timer")));
  topAction(head,control("×","Cerrar los relojes flotantes",PulsoSkin.RED,PulsoSkin.RED_SURFACE,PulsoSkin.RED_STROKE,()->stopSelf()));
  topAction(head,control("⚙","Tamaño y alarma",PulsoSkin.BLUE,PulsoSkin.PANEL,PulsoSkin.STROKE,()->settings()));
  panel.addView(head);
  prefs=getSharedPreferences("floating",MODE_PRIVATE);
  silence=option("■  Detener alarma",()->quiet());
  silence.setVisibility(View.GONE);panel.addView(silence,spaced());
  options=new ScrollView(this);options.setVisibility(View.GONE);
  panel.addView(options,new LinearLayout.LayoutParams(-1,dp(248)));
  timerRow=clockRow(false);watchRow=clockRow(true);
  timerValue.setOnClickListener(v->toggleSteps());
  timerTitle.setOnClickListener(v->toggleSteps());
  timerValue.setTooltipText("Objetivo y pasos");
  panel.addView(timerRow,spaced());panel.addView(watchRow,spaced());
  status=label("",11);status.setPadding(dp(7),dp(7),dp(7),0);panel.addView(status);
  details=new LinearLayout(this);details.setOrientation(LinearLayout.VERTICAL);
  details.setPadding(dp(8),dp(8),dp(8),dp(5));
  details.setBackground(PulsoSkin.card(this,0xffffffff,0xfffff3bf,0xffe8d48b,19));
  details.setVisibility(View.GONE);panel.addView(details,spaced());
  panel.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
   if(r-l!=or-ol||b-t!=ob-ot)moveTo(lp.x,lp.y);
  });
  full=new LinearLayout(this);full.setOrientation(LinearLayout.VERTICAL);
  while(panel.getChildCount()>0){
   View child=panel.getChildAt(0);panel.removeViewAt(0);full.addView(child);
  }
  panel.addView(full);
  micro=label("",17);micro.setGravity(Gravity.CENTER);micro.setMinHeight(dp(38));
  micro.setTypeface(Typeface.MONOSPACE);micro.setMaxLines(2);
  micro.setAutoSizeTextTypeUniformWithConfiguration(10,18,1,android.util.TypedValue.COMPLEX_UNIT_DIP);
  micro.setOnClickListener(v->{if(ringing){quiet();paint();}else {int saved=prefs.getInt("size",1);layoutSize(saved==3?0:saved);expanded=activeTask(clock("timer"))!=null;structure="";paint();}});
  micro.setOnTouchListener(new View.OnTouchListener(){
   int x,y;float rx,ry;boolean dragged;
   public boolean onTouch(View v,MotionEvent e){
    switch(e.getActionMasked()){
     case MotionEvent.ACTION_DOWN:
      x=lp.x;y=lp.y;rx=e.getRawX();ry=e.getRawY();dragged=false;return true;
     case MotionEvent.ACTION_MOVE:
      int dx=Math.round(e.getRawX()-rx),dy=Math.round(e.getRawY()-ry);
      if(Math.hypot(dx,dy)>ViewConfiguration.get(v.getContext()).getScaledTouchSlop())dragged=true;
      if(dragged)moveTo(x+dx,y+dy);return true;
     case MotionEvent.ACTION_UP:if(!dragged)v.performClick();return true;
     default:return true;
    }
   }
  });
  panel.addView(micro,new LinearLayout.LayoutParams(-1,-2));
  fold=option("Reducir a Micro",()->resize(3));full.addView(fold,1);
  resize(prefs.getInt("size",1));
  refreshSky();
  try{wm.addView(panel,lp);}catch(Exception e){stopSelf();return;}handler.post(tick);
 }
 SharedPreferences prefs;
 Button silence;
 ScrollView options;
 MediaPlayer player;
 boolean ringing;
 Runnable timeout=()->quiet();
 Button option(String title,Runnable callback){
  Button b=themedButton(title,13,PulsoSkin.TEXT,PulsoSkin.PANEL2,PulsoSkin.BLUE_STROKE);
  b.setMinHeight(dp(44));b.setOnClickListener(v->callback.run());return b;
 }
 LinearLayout full;
 TextView micro;
 Button fold;
 void resize(int size){
  prefs.edit().putInt("size",size).apply();
  layoutSize(size);
 }
 void layoutSize(int size){
  boolean small=size==3;
  options.setVisibility(View.GONE);
  full.setVisibility(small?View.GONE:View.VISIBLE);
  micro.setVisibility(small?View.VISIBLE:View.GONE);
  fold.setVisibility(prefs.getInt("size",1)==3?View.VISIBLE:View.GONE);
  if(small)size=0;
  Point screen=new Point();wm.getDefaultDisplay().getSize(screen);
  lp.width=Math.min(screen.x-dp(12),dp(small?116:new int[]{232,280,342}[size]));
  for(TextView value:new TextView[]{timerValue,watchValue})value.setTextSize(20+size*5);
  for(TextView title:new TextView[]{timerTitle,watchTitle})title.setVisibility(size==0?View.GONE:View.VISIBLE);
  for(LinearLayout row:new LinearLayout[]{timerRow,watchRow}){
   LinearLayout buttons=(LinearLayout)row.getChildAt(3);
   for(int i=0;i<buttons.getChildCount();i++){
    Button b=(Button)buttons.getChildAt(i);b.setTextSize(13+size*2);b.setPadding(0,0,0,0);
    b.getLayoutParams().height=dp(size==0?36:48);
   }
  }
  if(panel.isAttachedToWindow())wm.updateViewLayout(panel,lp);
 }
 void settings(){
  if(ringing){quiet();return;}
  if(options.getVisibility()==View.VISIBLE){options.setVisibility(View.GONE);return;}
  options.removeAllViews();
  LinearLayout list=new LinearLayout(this);list.setOrientation(LinearLayout.VERTICAL);options.addView(list);
  options.setVisibility(View.VISIBLE);
  list.addView(option("Micro · Solo reloj",()->resize(3)));
  LinearLayout sizes=new LinearLayout(this);list.addView(sizes);
  for(int i=0;i<3;i++){
   final int n=i;
   action(sizes,option(new String[]{"Mini","Medio","Grande"}[i],()->{resize(n);options.setVisibility(View.GONE);}));
  }
  boolean brief=prefs.getBoolean("brief",false);
  list.addView(option(brief?"Duración · 30 segundos":"Duración · Hasta detener",()->{
   prefs.edit().putBoolean("brief",!brief).apply();options.setVisibility(View.GONE);settings();
  }),spaced());
  AudioManager audio=getSystemService(AudioManager.class);
  list.addView(option("Volumen de alarma · "+audio.getStreamVolume(AudioManager.STREAM_ALARM)+"/"+audio.getStreamMaxVolume(AudioManager.STREAM_ALARM),()->startActivity(new Intent(Settings.ACTION_SOUND_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))),spaced());
  list.addView(label("TONO DE ALARMA",11),spaced());
  tone(list,"Predeterminado","");
  RingtoneManager manager=new RingtoneManager(this);manager.setType(RingtoneManager.TYPE_ALARM|RingtoneManager.TYPE_RINGTONE);
  try(android.database.Cursor cursor=manager.getCursor()){
   while(cursor.moveToNext()){
    Uri uri=manager.getRingtoneUri(cursor.getPosition());
    if(uri!=null)tone(list,cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX),uri.toString());
   }
  }catch(Exception ignored){list.addView(label("Usa el tono predeterminado de Android",12));}
 }
 void tone(LinearLayout list,String title,String uri){
  list.addView(option((prefs.getString("tone","").equals(uri)?"✓  ":"")+title,()->{
   prefs.edit().putString("tone",uri).apply();options.setVisibility(View.GONE);
   quiet();play(uri,0);handler.postDelayed(timeout,2200);
  }),spaced());
 }
 void play(String uri,int attempt){
  if(player!=null){player.release();player=null;}
  if(attempt>2){Toast.makeText(this,"No se pudo reproducir la alarma",Toast.LENGTH_LONG).show();return;}
  MediaPlayer p=new MediaPlayer();player=p;
  try{
   p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
   p.setLooping(true);p.setVolume(1f,1f);
   p.setOnErrorListener((mp,a,b)->{if(player==mp)play("",attempt+1);return true;});
   p.setOnPreparedListener(mp->{if(player==mp)mp.start();});
   p.setDataSource(this,uri.isEmpty()?RingtoneManager.getDefaultUri(attempt==2?RingtoneManager.TYPE_RINGTONE:RingtoneManager.TYPE_ALARM):Uri.parse(uri));
   p.prepareAsync();
  }catch(Exception e){play("",attempt+1);}
 }
 void quiet(){
  handler.removeCallbacks(timeout);
  if(player!=null){player.release();player=null;}
  ringing=false;if(silence!=null)silence.setVisibility(View.GONE);
 }
 void monitor(JSONObject t){
  long goal=t==null?0:t.optLong("goalSeconds");
  if(goal<=0||elapsed(t)<goal){
   if(ringing)quiet();
   if(prefs.contains("alerted"))prefs.edit().remove("alerted").apply();
   return;
  }
  String key=t.optString("date")+"|"+t.optString("taskId")+"|"+goal;
  if(!t.optBoolean("running")||key.equals(prefs.getString("alerted","")))return;
  prefs.edit().putString("alerted",key).apply();
  quiet();ringing=true;options.setVisibility(View.GONE);silence.setVisibility(View.VISIBLE);
  play(prefs.getString("tone",""),0);
  if(prefs.getBoolean("brief",false))handler.postDelayed(timeout,30000);
 }
 void moveTo(int x,int y){
  Point display=new Point();wm.getDefaultDisplay().getSize(display);
  x=Math.max(0,Math.min(x,display.x-lp.width));
  y=Math.max(0,Math.min(y,display.y-panel.getHeight()));
  if(x==lp.x&&y==lp.y)return;
  lp.x=x;lp.y=y;
  if(panel.isAttachedToWindow())wm.updateViewLayout(panel,lp);
 }
 LinearLayout.LayoutParams spaced(){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(6);return p;}
 TextView label(String text,int size){TextView v=PulsoSkin.label(this,text,size,color(PulsoSkin.MUTED));v.setTag(PulsoSkin.MUTED);return v;}
 Button control(String icon,String description,int tint,int fill,int stroke,Runnable action){
  Button b=themedButton(icon,17,tint,fill,stroke);
  b.setContentDescription(description);b.setTooltipText(description);b.setOnClickListener(v->action.run());return b;
 }
 void topAction(LinearLayout row,Button b){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(dp(48),dp(48));p.leftMargin=dp(5);row.addView(b,p);
 }
 void action(LinearLayout row,Button b){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,dp(48),1);
  if(row.getChildCount()>0)p.leftMargin=dp(3);
  row.addView(b,p);
 }
 LinearLayout clockRow(boolean watch){
  LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.VERTICAL);
  row.setPadding(dp(8),dp(8),dp(8),dp(7));
  int accent=watch?PulsoSkin.GREEN:PulsoSkin.BLUE;
  int surface=watch?PulsoSkin.GREEN_SURFACE:PulsoSkin.BLUE_SURFACE;
  int stroke=watch?PulsoSkin.GREEN_STROKE:PulsoSkin.BLUE_STROKE;
  row.setBackground(PulsoSkin.card(this,watch?0xffc8f3e8:PulsoSkin.PANEL2,PulsoSkin.PANEL3,stroke,15));
  TextView mode=PulsoSkin.label(this,watch?"CRONÓMETRO":"CUENTA REGRESIVA",10,accent);
  mode.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));mode.setLetterSpacing(.12f);row.addView(mode);
  TextView value=PulsoSkin.label(this,"00:00:00",27,PulsoSkin.TEXT);
  value.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));value.setFontFeatureSettings("tnum");value.setSingleLine(true);row.addView(value);
  TextView title=label(watch?"Cronómetro general":"Actividad",12);title.setMaxLines(1);
  title.setEllipsize(android.text.TextUtils.TruncateAt.END);row.addView(title);
  LinearLayout actions=new LinearLayout(this);row.addView(actions,spaced());
  String kind=watch?"stopwatch":"timer";
  if(!watch){
   action(actions,control("◎","Ver objetivo y pasos",accent,PulsoSkin.PANEL,PulsoSkin.STROKE,()->toggleSteps()));
   action(actions,control("+1","Añadir un minuto",accent,PulsoSkin.PANEL,PulsoSkin.STROKE,()->command("extend-timer",kind,1)));
  }
  Button pause=control("Ⅱ","Pausar reloj",accent,surface,stroke,()->{
   if(!watch&&ringing)quiet();
   JSONObject state=clock(kind);if(state!=null)command(state.optBoolean("running")?"pause-session":"resume-session",kind,0);
  });
  action(actions,pause);
  action(actions,control("↪","Guardar tiempo y liberar reloj",PulsoSkin.TEXT,PulsoSkin.PANEL,PulsoSkin.STROKE,()->command("release-session",kind,0)));
  action(actions,control("✓","Revisar y guardar tiempo",PulsoSkin.GREEN,PulsoSkin.PANEL,PulsoSkin.STROKE,()->{
   if(!watch&&ringing)quiet();
   open("review-session",kind);
   command("review-session",kind,0);
   layoutSize(3);
  }));
  Button more=control("⋯","Opciones del reloj",accent,PulsoSkin.PANEL,PulsoSkin.STROKE,()->{});
  more.setOnClickListener(v->{PopupMenu menu=new PopupMenu(this,more);menu.getMenu().add("Reiniciar");menu.getMenu().add("Descartar");menu.setOnMenuItemClickListener(item->{open("Reiniciar".contentEquals(item.getTitle())?"restart-session":"discard-session",kind);return true;});menu.show();});action(actions,more);
  if(watch){watchValue=value;watchTitle=title;watchMode=mode;pauseWatch=pause;}
  else{timerValue=value;timerTitle=title;timerMode=mode;pauseTimer=pause;}
  return row;
 }
 void showMode(Button pause,TextView mode,boolean watch,boolean running){
  pause.setText(running?"Ⅱ":"▶");
  String text=running?"Pausar reloj":"Reanudar reloj";
  pause.setContentDescription(text);pause.setTooltipText(text);
  mode.setText((watch?"CRONÓMETRO":"CUENTA REGRESIVA")+(running?"":" · EN PAUSA"));
 }
 JSONObject clock(String k){JSONObject s=MainActivity.state;return s==null?null:s.optJSONObject(k);}
 boolean fresh(){return MainActivity.current.get()!=null&&MainActivity.stateAt>0&&SystemClock.elapsedRealtime()-MainActivity.stateAt<7000;}
 void command(String action,String kind,int min){MainActivity a=MainActivity.current.get();if(a==null||!a.send(action,kind,min)){Toast.makeText(this,"Abre PULSO para recuperar la conexión",Toast.LENGTH_SHORT).show();}}
 void open(String action,String kind){startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("action",action).putExtra("kind",kind).putExtra("overlayToken",MainActivity.OVERLAY_TOKEN));}
 long elapsed(JSONObject t){long e=t.optLong("elapsed");if(t.optBoolean("running"))e+=Math.max(0,(System.currentTimeMillis()-t.optLong("startedAt"))/1000);return Math.max(0,e);}
 String fmt(long e){return String.format(Locale.US,"%02d:%02d:%02d",e/3600,e/60%60,e%60);}
 JSONObject activeTask(JSONObject t){if(t==null||MainActivity.state==null)return null;JSONArray tasks=MainActivity.state.optJSONArray("tasks");if(tasks!=null)for(int i=0;i<tasks.length();i++){JSONObject x=tasks.optJSONObject(i);if(x!=null&&x.optString("id").equals(t.optString("taskId"))&&x.optString("date").equals(t.optString("date")))return x;}return null;}
 ScrollView stepScroll;
 String stepsFor="";
 void toggleSteps(){
  if(activeTask(clock("timer"))==null){
   Toast.makeText(this,"Inicia el timer desde una actividad para ver sus pasos",Toast.LENGTH_SHORT).show();return;
  }
  expanded=!expanded;structure="";paint();
 }
 void paint(){
  if(panel==null)return;
  refreshSky();
  JSONObject t=clock("timer"),w=clock("stopwatch");timerRow.setVisibility(t==null?View.GONE:View.VISIBLE);watchRow.setVisibility(w==null?View.GONE:View.VISIBLE);
  monitor(t);
  if(micro.getVisibility()==View.VISIBLE){
   String time=t==null?"":fmt(Math.max(0,t.optLong("goalSeconds")-elapsed(t)));
   if(w!=null)time+=(t==null?"":"\n")+fmt(elapsed(w));
   micro.setTextColor(color(ringing?PulsoSkin.RED:t!=null?PulsoSkin.BLUE:PulsoSkin.GREEN));
   micro.setText(ringing?"■ Detener":time.isEmpty()?"PULSO":time);
   micro.setContentDescription(ringing?"Detener alarma":time+" · Toca para ver controles o arrastra para mover");
  }
  if(t!=null){timerValue.setText(fmt(Math.max(0,t.optLong("goalSeconds")-elapsed(t))));timerTitle.setText(t.optString("title"));showMode(pauseTimer,timerMode,false,t.optBoolean("running"));}
  if(w!=null){watchValue.setText(fmt(elapsed(w)));showMode(pauseWatch,watchMode,true,w.optBoolean("running"));}
  MainActivity activeActivity=MainActivity.current.get();boolean pending=activeActivity!=null&&activeActivity.clockCommandPending;
  status.setText(pending?"Aplicando cambio…":SystemClock.elapsedRealtime()-MainActivity.clockFeedbackAt<8000&&!MainActivity.clockFeedback.isEmpty()?MainActivity.clockFeedback:!fresh()?"Sin enlace · abre PULSO":t==null&&w==null?"Inicia un reloj desde PULSO":"");status.setVisibility(status.length()==0?View.GONE:View.VISIBLE);
  JSONObject task=activeTask(t);String signature=(expanded?"1":"0")+(task==null?"":task.toString())+fresh();
  if(!signature.equals(structure)){structure=signature;
   String taskKey=task==null?"":task.optString("date")+":"+task.optString("id");
   int oldY=stepScroll!=null&&stepsFor.equals(taskKey)?stepScroll.getScrollY():0;
   stepsFor=taskKey;stepScroll=null;details.removeAllViews();details.setVisibility(expanded&&task!=null?View.VISIBLE:View.GONE);if(expanded&&task!=null){TextView h=PulsoSkin.label(this,(sky==2?"☾":sky==1?"◒":"☀")+"  OBJETIVO",11,color(0xff785509));h.setLetterSpacing(.08f);details.addView(h);TextView objective=PulsoSkin.label(this,task.optString("objective").isEmpty()?"Sin objetivo":task.optString("objective"),13,color(0xff183957));objective.setMaxLines(4);objective.setEllipsize(android.text.TextUtils.TruncateAt.END);details.addView(objective,spaced());
   ScrollView scroll=new ScrollView(this);LinearLayout steps=new LinearLayout(this);steps.setOrientation(LinearLayout.VERTICAL);scroll.addView(steps);JSONArray arr=task.optJSONArray("steps");int total=arr==null?0:arr.length(),completed=0;
   for(int i=0;i<total;i++)if(arr.optJSONObject(i)!=null&&arr.optJSONObject(i).optBoolean("done"))completed++;
   details.addView(PulsoSkin.label(this,total==0?"Sin pasos":"PASOS   "+completed+" / "+total,12,color(0xff116853)),spaced());
   if(arr!=null)for(int i=0;i<arr.length();i++){JSONObject step=arr.optJSONObject(i);if(step==null)continue;CheckBox box=new CheckBox(this);box.setText(step.optString("text"));box.setTextColor(color(0xff183957));box.setTextSize(12);box.setMinHeight(dp(48));box.setButtonTintList(ColorStateList.valueOf(color(0xff1573a5)));box.setChecked(step.optBoolean("done"));
   if(box.isChecked()){box.setTextColor(color(0xff116853));box.setPaintFlags(box.getPaintFlags()|android.graphics.Paint.STRIKE_THRU_TEXT_FLAG);}
   box.setEnabled(fresh());box.setOnCheckedChangeListener((v,done)->{MainActivity a=MainActivity.current.get();if(a==null||!a.step(task,step,done)){structure="";paint();}else {v.setEnabled(false);handler.postDelayed(()->{if(v.isAttachedToWindow()&&!v.isEnabled()){structure="";paint();Toast.makeText(this,"No se confirmó el paso. Revisa PULSO.",Toast.LENGTH_SHORT).show();}},3500);}});steps.addView(box);}
   if(total>0){
    stepScroll=scroll;scroll.setVerticalScrollBarEnabled(true);scroll.setScrollbarFadingEnabled(false);
    details.addView(scroll,new LinearLayout.LayoutParams(-1,Math.min(dp(160),dp(52)*total)));
    scroll.post(()->scroll.scrollTo(0,oldY));
   }Button edit=themedButton("Editar en PULSO",12,PulsoSkin.BLUE,PulsoSkin.PANEL,PulsoSkin.STROKE);edit.setOnClickListener(v->open("open-task","timer"));details.addView(edit,spaced());
  }}
 }
 Runnable tick=new Runnable(){public void run(){paint();handler.postDelayed(this,500);}};
 @Override public int onStartCommand(Intent i,int flags,int startId){if(i!=null&&"mute".equals(i.getAction()))quiet();if(i!=null&&"stop".equals(i.getAction()))stopSelf();return START_NOT_STICKY;}
 @Override public void onDestroy(){running=false;quiet();handler.removeCallbacksAndMessages(null);if(wm!=null&&panel!=null)try{wm.removeView(panel);}catch(Exception ignored){}super.onDestroy();}
}
