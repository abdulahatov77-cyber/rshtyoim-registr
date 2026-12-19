// Bot to'xtasa ogohlantirish xabarlari matni (Deno funksiyasi va Node sinovi uchun umumiy).

export function vaqtMatn(iso) {
  const q = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${q.day}.${q.month} ${q.hour}:${q.minute}`;
}

export function davomiylikMatn(dan, gacha) {
  const daq = Math.max(1, Math.round((new Date(gacha).getTime() - new Date(dan).getTime()) / 60000));
  const soat = Math.floor(daq / 60), qol = daq % 60;
  if (soat === 0) return `${daq} daqiqa`;
  return qol ? `${soat} soat ${qol} daqiqa` : `${soat} soat`;
}

export function xabarMatni(j) {
  if (j.holat === 'toxtadi') {
    return `⚠️ INSULT NAZORAT boti to'xtadi.\n` +
      `Oxirgi marta ${vaqtMatn(j.toxtagan)} da ishlagan (Toshkent vaqti).\n` +
      `Hozir bemorlarga dori eslatmalari va shifokor javoblari yuborilmayapti. Botni qayta ishga tushirish kerak.`;
  }
  if (j.holat === 'tiklandi') {
    return `✅ INSULT NAZORAT boti yana ishlayapti.\n` +
      `To'xtab turgan vaqti: ${vaqtMatn(j.toxtagan)} dan ${vaqtMatn(j.hozir)} gacha (${davomiylikMatn(j.toxtagan, j.hozir)}).\n` +
      `Navbatdagi xabarlar yana yuborilmoqda. 2 soatdan eski dori eslatmalari yuborilmaydi.`;
  }
  return null;
}
