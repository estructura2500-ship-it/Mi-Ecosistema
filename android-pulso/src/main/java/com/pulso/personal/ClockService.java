package com.pulso.personal;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.Locale;

public class ClockService extends Service{
 static boolean running=false;
 WindowManager wm;WindowManager.LayoutParams lp;LinearLayout panel;
 Handler handler=new Handler(Looper.getMainLooper());
 TextView timerValue,watchValue,timerTitle,watchTitle,status;
 LinearLayout timerRow,watchRow,details;
 Button pauseTimer,pauseWatch;
 String structure="";boolean expanded=false;
 @Override public IBinder onBind(Intent i){return null;}
 int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 @Override public void onCreate(){super.onCreate();
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel("pulso_clocks","Relojes PULSO",NotificationManager.IMPORTANCE_LOW));
  Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent pending=PendingIntent.getActivity(this,1,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  PendingIntent stop=PendingIntent.getService(this,2,new Intent(this,ClockService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  Notification n=new Notification.Builder(this,"pulso_clocks").setSmallIcon(R.drawable.pulso_icon).setContentTitle("PULSO · Relojes flotantes").setContentText("Toca para abrir PULSO").setContentIntent(pending).setOngoing(true).addAction(new Notification.Action.Builder(null,"Cerrar relojes",stop).build()).build();
  startForeground(44,n);running=true;
  if(!Settings.canDrawOverlays(this)){stopSelf();return;}
  wm=getSystemService(WindowManager.class);
  lp=new WindowManager.LayoutParams(dp(280),WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
  lp.gravity=Gravity.TOP|Gravity.LEFT;lp.x=dp(12);lp.y=dp(95);
  panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(dp(5),dp(4),dp(5),dp(4));panel.setBackground(bg(0xff101d32,0xff5079ab));
  LinearLayout head=new LinearLayout(this);TextView grip=label("⠿ PULSO",11);head.addView(grip,new LinearLayout.LayoutParams(0,dp(26),1));grip.setGravity(Gravity.CENTER_VERTICAL);
  grip.setOnTouchListener(new View.OnTouchListener(){int x,y;float rx,ry;public boolean onTouch(View v,MotionEvent e){switch(e.getAction()){case MotionEvent.ACTION_DOWN:x=lp.x;y=lp.y;rx=e.getRawX();ry=e.getRawY();return true;case MotionEvent.ACTION_MOVE:lp.x=x+Math.round(e.getRawX()-rx);lp.y=y+Math.round(e.getRawY()-ry);wm.updateViewLayout(panel,lp);return true;}return true;}});
  head.addView(btn("↗",()->open("open-task","timer")));head.addView(btn("×",()->stopSelf()));panel.addView(head);
  timerRow=clockRow(false);watchRow=clockRow(true);panel.addView(timerRow);panel.addView(watchRow);
  status=label("",10);panel.addView(status);details=new LinearLayout(this);details.setOrientation(LinearLayout.VERTICAL);panel.addView(details);
  try{wm.addView(panel,lp);}catch(Exception e){stopSelf();return;}handler.post(tick);
 }
 GradientDrawable bg(int fill,int border){GradientDrawable d=new GradientDrawable();d.setColor(fill);d.setCornerRadius(dp(10));d.setStroke(dp(1),border);return d;}
 TextView label(String text,int size){TextView v=new TextView(this);v.setText(text);v.setTextColor(Color.WHITE);v.setTextSize(size);return v;}
 Button btn(String t,Runnable action){Button b=new Button(this);b.setAllCaps(false);b.setText(t);b.setTextSize(11);b.setMinHeight(0);b.setMinimumHeight(0);b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(5),0,dp(5),0);b.setLayoutParams(new LinearLayout.LayoutParams(dp(t.length()>3?43:34),dp(31)));b.setOnClickListener(v->action.run());return b;}
 LinearLayout clockRow(boolean watch){LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(4),dp(3),dp(3),dp(3));row.setBackground(bg(watch?0xff122d35:0xff142842,watch?0xff588f88:0xff5b8fe3));
  LinearLayout left=new LinearLayout(this);left.setOrientation(LinearLayout.VERTICAL);TextView value=label("00:00:00",18);value.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);TextView title=label(watch?"Cronómetro general":"Actividad",10);title.setMaxLines(1);title.setEllipsize(android.text.TextUtils.TruncateAt.END);left.addView(value);left.addView(title);row.addView(left,new LinearLayout.LayoutParams(0,-2,1));
  String kind=watch?"stopwatch":"timer";if(!watch){row.addView(btn("◎",()->{expanded=!expanded;structure="";paint();}));row.addView(btn("+5",()->command("extend-timer",kind,5)));}
  Button pause=btn("Ⅱ",()->{JSONObject s=clock(kind);if(s!=null)command(s.optBoolean("running")?"pause-session":"resume-session",kind,0);});row.addView(pause);Button release=btn("↪",()->command("release-session",kind,0));release.setContentDescription("Guardar tiempo y liberar reloj");release.setTooltipText("Guardar y liberar");row.addView(release);row.addView(btn("✓",()->open("finish-session",kind)));
  if(watch){watchValue=value;watchTitle=title;pauseWatch=pause;}else{timerValue=value;timerTitle=title;pauseTimer=pause;}return row;
 }
 JSONObject clock(String k){JSONObject s=MainActivity.state;return s==null?null:s.optJSONObject(k);}
 boolean fresh(){return MainActivity.current.get()!=null&&MainActivity.stateAt>0&&SystemClock.elapsedRealtime()-MainActivity.stateAt<7000;}
 void command(String action,String kind,int min){MainActivity a=MainActivity.current.get();if(!fresh()||a==null||!a.send(action,kind,min))Toast.makeText(this,"Abre PULSO para recuperar la conexión",Toast.LENGTH_SHORT).show();}
 void open(String action,String kind){startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("action",action).putExtra("kind",kind).putExtra("overlayToken",MainActivity.OVERLAY_TOKEN));}
 long elapsed(JSONObject t){long e=t.optLong("elapsed");if(t.optBoolean("running"))e+=Math.max(0,(System.currentTimeMillis()-t.optLong("startedAt"))/1000);return Math.max(0,e);}
 String fmt(long e){return String.format(Locale.US,"%02d:%02d:%02d",e/3600,e/60%60,e%60);}
 JSONObject activeTask(JSONObject t){if(t==null||MainActivity.state==null)return null;JSONArray tasks=MainActivity.state.optJSONArray("tasks");if(tasks!=null)for(int i=0;i<tasks.length();i++){JSONObject x=tasks.optJSONObject(i);if(x!=null&&x.optString("id").equals(t.optString("taskId"))&&x.optString("date").equals(t.optString("date")))return x;}return null;}
 void paint(){
  if(panel==null)return;
  JSONObject t=clock("timer"),w=clock("stopwatch");timerRow.setVisibility(t==null?View.GONE:View.VISIBLE);watchRow.setVisibility(w==null?View.GONE:View.VISIBLE);
  if(t!=null){timerValue.setText(fmt(Math.max(0,t.optLong("goalSeconds")-elapsed(t))));timerTitle.setText(t.optString("title"));pauseTimer.setText(t.optBoolean("running")?"Ⅱ":"▶");}
  if(w!=null){watchValue.setText(fmt(elapsed(w)));pauseWatch.setText(w.optBoolean("running")?"Ⅱ":"▶");}
  status.setText(!fresh()?"Sin enlace · abre PULSO":t==null&&w==null?"Inicia un reloj desde PULSO":"");status.setVisibility(status.length()==0?View.GONE:View.VISIBLE);
  JSONObject task=activeTask(t);String signature=(expanded?"1":"0")+(task==null?"":task.toString())+fresh();
  if(!signature.equals(structure)){structure=signature;details.removeAllViews();if(expanded&&task!=null){TextView h=label("Objetivo o resultado buscado",11);details.addView(h);TextView objective=label(task.optString("objective").isEmpty()?"Sin objetivo":task.optString("objective"),12);objective.setMaxLines(5);details.addView(objective);
   ScrollView scroll=new ScrollView(this);LinearLayout steps=new LinearLayout(this);steps.setOrientation(LinearLayout.VERTICAL);scroll.addView(steps);JSONArray arr=task.optJSONArray("steps");if(arr!=null)for(int i=0;i<arr.length();i++){JSONObject step=arr.optJSONObject(i);if(step==null)continue;CheckBox box=new CheckBox(this);box.setText(step.optString("text"));box.setTextColor(Color.WHITE);box.setTextSize(12);box.setChecked(step.optBoolean("done"));box.setEnabled(fresh());box.setOnCheckedChangeListener((v,done)->{MainActivity a=MainActivity.current.get();if(a==null||!a.step(task,step,done)){structure="";paint();}else v.setEnabled(false);});steps.addView(box);}
   details.addView(scroll,new LinearLayout.LayoutParams(-1,Math.min(dp(180),dp(42)*(arr==null?0:arr.length()))));Button edit=btn("Editar en PULSO",()->open("open-task","timer"));edit.setLayoutParams(new LinearLayout.LayoutParams(-1,dp(34)));details.addView(edit);
  }}
 }
 Runnable tick=new Runnable(){public void run(){paint();handler.postDelayed(this,500);}};
 @Override public int onStartCommand(Intent i,int flags,int startId){if(i!=null&&"stop".equals(i.getAction()))stopSelf();return START_NOT_STICKY;}
 @Override public void onDestroy(){running=false;handler.removeCallbacksAndMessages(null);if(wm!=null&&panel!=null)try{wm.removeView(panel);}catch(Exception ignored){}super.onDestroy();}
}
