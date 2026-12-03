"use client";
import {useEffect} from "react";
export default function SessionRenewal(){
  useEffect(()=>{
    let stopped=false,busy=false;
    async function renew(){
      if(stopped||busy||document.hidden)return;
      busy=true;
      try{await fetch("/api/auth/admin-heartbeat",{method:"POST",cache:"no-store"});}catch{}finally{busy=false;}
    }
    const timer=setInterval(renew,60000);
    document.addEventListener("visibilitychange",renew);window.addEventListener("online",renew);
    renew();
    return()=>{stopped=true;clearInterval(timer);document.removeEventListener("visibilitychange",renew);window.removeEventListener("online",renew);};
  },[]);
  return null;
}
