package com.pulso.personal;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
import android.widget.Button;
import android.widget.TextView;

/** Native equivalents of the shared PULSO web colors and control geometry. */
final class PulsoSkin {
 static final int BG=0xffb9e7fc, PANEL=0xfff5fcff, PANEL2=0xffd9f2ff, PANEL3=0xffffffff;
 static final int STROKE=0xffa3cce2, TEXT=0xff113657, MUTED=0xff395e79;
 static final int BLUE=0xff056298, BLUE_SURFACE=0xffc3eaff, BLUE_STROKE=0xff78bddd;
 static final int GREEN=0xff12684f, GREEN_SURFACE=0xffd4f5e7, GREEN_STROKE=0xff78c9ab;
 static final int RED=0xffa52945, RED_SURFACE=0xffffedf2, RED_STROKE=0xffee9eae;

 static int sky(String mode,int hour){
  if("morning".equals(mode))return 0;
  if("afternoon".equals(mode))return 1;
  if("night".equals(mode))return 2;
  return hour>=7&&hour<14?0:hour>=14&&hour<20?1:2;
 }
 static int currentSky(String mode){return sky(mode,java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY));}
 static int color(int sky,int base){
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
   case 0xff785509:return color(sky,PulsoSkin.BLUE);
   case 0xff183957:return color(sky,PulsoSkin.TEXT);
   case 0xff116853:return color(sky,PulsoSkin.GREEN);
   case 0xff1573a5:return color(sky,PulsoSkin.BLUE);
   case 0xfffff3bf:return color(sky,PulsoSkin.PANEL2);
   case 0xffe8d48b:return color(sky,PulsoSkin.STROKE);
   default:return base;
  }
 }

 static void paintButton(Context ctx,Button button,int ink,int surface,int stroke){
  button.setTextColor(ink);
  button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x337ba7ff),card(ctx,surface,surface,stroke,12),null));
 }
 private PulsoSkin(){}
 static int dp(Context ctx,int value){return Math.round(value*ctx.getResources().getDisplayMetrics().density);}
 static GradientDrawable card(Context ctx,int start,int end,int stroke,int radius){
  GradientDrawable shape=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{start,end});
  shape.setCornerRadius(dp(ctx,radius));
  shape.setStroke(dp(ctx,1),stroke);
  return shape;
 }
 static TextView label(Context ctx,String value,int size,int tint){
  TextView view=new TextView(ctx);
  view.setText(value);view.setTextSize(size);view.setTextColor(tint);view.setIncludeFontPadding(false);
  return view;
 }
 static Button button(Context ctx,String label,int size,int tint,int surface,int stroke){
  Button b=new Button(ctx);
  b.setAllCaps(false);b.setText(label);b.setTextColor(tint);b.setTextSize(size);b.setGravity(Gravity.CENTER);
  b.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
  b.setIncludeFontPadding(false);b.setMinHeight(dp(ctx,48));b.setMinimumHeight(dp(ctx,48));
  b.setMinWidth(0);b.setMinimumWidth(0);b.setPadding(dp(ctx,5),dp(ctx,5),dp(ctx,5),dp(ctx,5));
  b.setStateListAnimator(null);b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x337ba7ff),card(ctx,surface,surface,stroke,12),null));
  b.setHighlightColor(Color.TRANSPARENT);
  return b;
 }
}
