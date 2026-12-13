package com.pulso.personal;

import android.app.*;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;

public final class PlanSound extends Service {
 static String current="";
 private final Handler handler=new Handler(Looper.getMainLooper());
 private MediaPlayer player;
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int id){
  if(i==null||"dismiss".equals(i.getAction())||!PlanAlarm.notifications(this)){stopSelf();return START_NOT_STICKY;}
  String title=i.getStringExtra("title");
  current=current.isEmpty()?title:current+" · "+title;
  NotificationChannel ch=new NotificationChannel(PlanAlarm.CHANNEL,"Alarmas del plan",NotificationManager.IMPORTANCE_HIGH);
  ch.setSound(null,null);
  ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
  getSystemService(NotificationManager.class).createNotificationChannel(ch);
  PendingIntent stop=PendingIntent.getService(this,82,new Intent(this,PlanSound.class).setAction("dismiss"),PlanAlarm.FLAGS);
  Notification n=new Notification.Builder(this,PlanAlarm.CHANNEL)
    .setSmallIcon(R.drawable.pulso_icon).setCategory(Notification.CATEGORY_ALARM)
    .setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true)
    .setContentTitle("PULSO · Alarma").setContentText(current)
    .setStyle(new Notification.BigTextStyle().bigText(current))
    .setContentIntent(PlanAlarm.open(this)).setDeleteIntent(stop)
    .addAction(new Notification.Action.Builder(null,"Detener alarma",stop).build()).build();
  startForeground(8301,n);
  SharedPreferences options=getSharedPreferences("floating",MODE_PRIVATE);
  handler.removeCallbacksAndMessages(null);
  if(options.getBoolean("brief",false))handler.postDelayed(()->stopSelf(),30000);
  play(options.getString("tone",""),0);
  return START_NOT_STICKY;
 }
 private void play(String tone,int attempt){
  if(player!=null){player.release();player=null;}
  if(attempt>2){handler.postDelayed(()->stopSelf(),30000);return;}
  MediaPlayer p=new MediaPlayer();player=p;
  try{
   p.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
   p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
   p.setLooping(true);
   p.setOnErrorListener((mp,a,b)->{if(player==mp)play("",attempt+1);return true;});
   p.setOnPreparedListener(mp->{if(player==mp)mp.start();});
   p.setDataSource(this,tone.isEmpty()?RingtoneManager.getDefaultUri(attempt==2?RingtoneManager.TYPE_RINGTONE:RingtoneManager.TYPE_ALARM):Uri.parse(tone));
   p.prepareAsync();
  }catch(Exception e){play("",attempt+1);}
 }
 @Override public void onDestroy(){
  current="";
  handler.removeCallbacksAndMessages(null);
  if(player!=null){player.release();player=null;}
  stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
 }
}
