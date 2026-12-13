package com.pulso.personal;

import android.app.*;
import android.content.*;
import android.os.Build;
import org.json.*;
import java.time.*;
import java.util.*;

public final class PlanAlarm extends BroadcastReceiver {
 static final String FIRE="com.pulso.personal.PLAN_ALARM";
 static final String CHANNEL="plan_alarms";
 static final int FLAGS=PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("plan_alarms",Context.MODE_PRIVATE);}
 static boolean exact(Context c){
  return Build.VERSION.SDK_INT<31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
 }
 static boolean notifications(Context c){
  NotificationManager nm=c.getSystemService(NotificationManager.class);
  NotificationChannel channel=nm.getNotificationChannel(CHANNEL);
  return nm.areNotificationsEnabled() && (channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE);
 }
 static PendingIntent open(Context c){
  return PendingIntent.getActivity(c,81,new Intent(c,MainActivity.class).setAction("plan").addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),FLAGS);
 }
 static final class Next {
  long at=Long.MAX_VALUE;
  String title="";
  void add(long when,String name){
   if(when<at){at=when;title=name;}
   else if(when==at&&title.length()<300)title+=" · "+name;
  }
 }
 // Rules are local wall times. Explicit dated occurrences override repeat rules.
 static Next next(JSONArray rules,long now,ZoneId zone){
  LocalDate today=Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
  Next result=new Next();
  for(int i=0;i<rules.length();i++){
   try{
    JSONObject r=rules.getJSONObject(i);
    LocalDate start=LocalDate.parse(r.getString("start")), end=r.has("end")?LocalDate.parse(r.getString("end")):LocalDate.MAX;
    LocalTime time=LocalTime.parse(r.getString("time"));
    String name=r.getString("title").trim();
    if(name.isEmpty())continue;
    int days=r.optInt("days",127)&127;
    if(days==0)continue;
    Set<String> skip=new HashSet<>();
    JSONArray dates=r.optJSONArray("skip");
    if(dates!=null)for(int j=0;j<dates.length();j++)skip.add(dates.optString(j));
    LocalDate date=start.isAfter(today)?start:today;
    for(int j=0;j<8+7*skip.size()&&!date.isAfter(end);j++,date=date.plusDays(1)){
     if((days&(1<<(date.getDayOfWeek().getValue()%7)))==0||skip.contains(date.toString()))continue;
     long when=date.atTime(time).atZone(zone).toInstant().toEpochMilli();
     if(when<=now)continue;
     result.add(when,name.substring(0,Math.min(name.length(),120)));break;
    }
   }catch(Exception invalid){ /* Ignore one malformed record in an imported plan. */ }
  }
  return result;
 }
 static void schedule(Context c,String data,boolean force){
  SharedPreferences p=prefs(c);
  boolean allowed=exact(c)&&notifications(c);
  if(!force && data.equals(p.getString("rules","")) && allowed==p.getBoolean("allowed",false))return;
  AlarmManager am=c.getSystemService(AlarmManager.class);
  PendingIntent fire=PendingIntent.getBroadcast(c,80,new Intent(c,PlanAlarm.class).setAction(FIRE),FLAGS);
  try{
   JSONArray rules=new JSONArray(data);
   Next target=allowed?next(rules,System.currentTimeMillis(),ZoneId.systemDefault()):new Next();
   if(target.at==Long.MAX_VALUE)am.cancel(fire);
   else am.setAlarmClock(new AlarmManager.AlarmClockInfo(target.at,open(c)),fire);
   p.edit().putString("rules",data).putBoolean("allowed",allowed).putLong("at",target.at).putString("title",target.title).apply();
  }catch(Exception e){
   am.cancel(fire);
   p.edit().putBoolean("allowed",false).remove("at").apply();
  }
 }
 @Override public void onReceive(Context c,Intent intent){
  SharedPreferences p=prefs(c);
  long elapsed=System.currentTimeMillis()-p.getLong("at",Long.MAX_VALUE);
  if(FIRE.equals(intent.getAction())&&elapsed>=0&&elapsed<300000&&exact(c)&&notifications(c)){
   try{
    c.startForegroundService(new Intent(c,PlanSound.class).putExtra("title",p.getString("title","Alarma")));
   }catch(RuntimeException e){android.util.Log.w("Pulso","No se pudo iniciar la alarma",e);}
  }
  schedule(c,p.getString("rules","[]"),true);
 }
}
