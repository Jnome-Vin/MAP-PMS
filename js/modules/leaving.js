// แจ้งออก + วันสิ้นสัญญา: บันทึกวันที่แจ้ง/วันที่จะย้ายออก และหน้าต่างกระพริบเตือนล่วงหน้า 2 เดือนตอนเข้าโปรแกรม
// tenant.notice = { date, outDate, note, by, at } · tenant.endDate = วันสิ้นสัญญา (ไม่บังคับ — สัญญาปกติไม่มีวันสิ้น)
import * as db from '../core/db.js';
import * as M from '../core/model.js';
import * as auth from '../core/auth.js';
import { esc, thDate, toast, openModal, closeModal, confirmBox } from '../core/ui.js';

const CSS = `
@keyframes lv-box{0%,100%{box-shadow:0 0 0 5px #c0392b,0 0 34px rgba(192,57,43,.75)}50%{box-shadow:0 0 0 5px #ffd2cb,0 0 0 rgba(192,57,43,0)}}
@keyframes lv-hd{0%,100%{background:#c0392b}50%{background:#7a1d12}}
.modal-box.lv-blink{animation:lv-box 1.2s ease-in-out infinite;box-shadow:0 0 0 5px #c0392b}
.lv-blink .lv-h{animation:lv-hd 1.2s ease-in-out infinite;background:#c0392b;color:#fff;border-radius:8px;padding:10px 14px;margin-right:46px}
@media (prefers-reduced-motion:reduce){.modal-box.lv-blink,.lv-blink .lv-h{animation:none}}
@media print{.modal-box.lv-blink,.lv-blink .lv-h{animation:none;box-shadow:none}}
`;

// รูปคนลากกระเป๋า = แจ้งออก (ขนาดตามตัวอักษร · บนการ์ดห้องใหญ่กว่า ดู .leave-ic ใน app.css)
export const LEAVE_IC = '<img class="leave-ic" src="assets/leaving.png" alt="แจ้งออก">';
const daysTxt = i => i.days > 0 ? `อีก ${i.days} วัน` : i.days === 0 ? 'วันนี้' : `เลยมา ${-i.days} วัน`;
export const leavePill = i => `<span class="pill ${i.over ? 'bad' : i.soon ? 'warn' : 'info'}" style="white-space:normal">${i.kind === 'notice' ? LEAVE_IC + ' ออก' : '📅 สิ้นสัญญา'} ${thDate(i.date)} · ${daysTxt(i)}</span>`;

// ---------- แจ้งออก ----------
export function openNotice(t, done) {
  const today = M.isoDay(), n = t.notice || {};
  const date0 = n.date || today;
  let touched = !!n.outDate;   // ผู้ใช้กำหนดวันย้ายออกเองแล้ว → ไม่เติมทับ
  const box = openModal(`<h3>${LEAVE_IC} แจ้งออก — ห้อง ${esc(t.room)}</h3><p style="margin-top:-8px">${esc(t.name)}</p>
    <form class="form" onsubmit="return false">
      <label class="req">วันที่แจ้งออก</label><input id="nt-date" type="date" value="${esc(date0)}">
      <label class="req">วันที่จะย้ายออก</label><input id="nt-out" type="date" value="${esc(n.outDate || M.noticeOutDate(date0))}">
      <label>หมายเหตุ</label><input id="nt-note" value="${esc(n.note || '')}" placeholder="เช่น แจ้งทางไลน์, ย้ายที่ทำงาน">
    </form>
    <div class="note" id="nt-hint" style="margin-top:8px"></div>
    <div class="err" id="nt-err"></div>
    <div class="form-acts">${t.notice ? '<button class="btn danger" id="nt-del">ยกเลิกการแจ้งออก</button>' : ''}<button class="btn" id="nt-x">ปิด</button><button class="btn pri" id="nt-ok">บันทึก</button></div>`);
  const q = id => box.querySelector('#' + id);
  const hint = () => {
    const d = q('nt-date').value, o = q('nt-out').value, rule = M.noticeOutDate(d);
    q('nt-hint').innerHTML = !rule ? '' : `ตามสัญญาข้อ 7 (แจ้งล่วงหน้า 30 วัน มีผลสิ้นเดือน) = <b>${thDate(rule)}</b> · แก้ได้`
      + (o && o < rule ? '<br><span style="color:var(--warn)">⚠️ วันที่จะย้ายออกเร็วกว่าเงื่อนไขในสัญญา</span>' : '');
  };
  q('nt-date').oninput = () => { if (!touched) q('nt-out').value = M.noticeOutDate(q('nt-date').value); hint(); };
  q('nt-out').oninput = () => { touched = true; hint(); };
  hint();
  const put = async notice => {
    const cur = db.get('tenants', t.id);
    if (!cur?.active) { closeModal(); return toast('ผู้เช่ารายนี้ย้ายออกแล้ว'); }
    await db.put('tenants', { ...cur, notice });
    closeModal();
    toast(notice ? `บันทึกแจ้งออกห้อง ${t.room} แล้ว · ย้ายออก ${thDate(notice.outDate)}` : `ยกเลิกการแจ้งออกห้อง ${t.room} แล้ว`, 3500);
    done?.();
  };
  q('nt-x').onclick = closeModal;
  q('nt-ok').onclick = () => {
    const date = q('nt-date').value, outDate = q('nt-out').value;
    if (!date || !outDate) return q('nt-err').textContent = 'กรุณาใส่วันที่แจ้งออก และวันที่จะย้ายออก';
    if (outDate < date) return q('nt-err').textContent = 'วันที่จะย้ายออกต้องไม่ก่อนวันที่แจ้งออก';
    put({ date, outDate, note: q('nt-note').value.trim(), by: auth.current()?.email || '', at: new Date().toISOString() });
  };
  q('nt-del')?.addEventListener('click', async () => {
    closeModal();
    if (await confirmBox(`ยกเลิกการแจ้งออกของ ${t.name} ห้อง ${t.room}? (ผู้เช่าอยู่ต่อ)`, 'ยกเลิกการแจ้งออก')) put(null);
  });
}

// ---------- หน้าต่างเตือนตอนเข้าโปรแกรม ----------
const metaKey = () => 'leaveAck:' + (auth.current()?.email || '');
const ackKey = x => `${x.t.id}|${x.i.kind}|${x.i.date}`;   // เปลี่ยนวันใหม่ = เตือนใหม่
export const leavingList = () => db.all('tenants').filter(t => t.active).map(t => ({ t, i: M.leaveInfo(t) }))
  .filter(x => x.i && (x.i.soon || x.i.over)).sort((a, b) => a.i.date.localeCompare(b.i.date) || a.t.room.localeCompare(b.t.room));

let shownFor = '';   // แสดงครั้งเดียวต่อการเข้าโปรแกรม (ไม่เด้งซ้ำตอนเปลี่ยนเมนู)
export const resetLeaving = () => { shownFor = ''; };

// คืนค่าเมื่อหน้าต่างปิดแล้ว (หรือไม่มีอะไรต้องเตือน)
export async function checkLeaving() {
  const who = auth.current()?.email; if (!who) return;
  const tag = who + '|' + M.isoDay();
  if (shownFor === tag) return;
  const ack = (await db.meta(metaKey())) || {};
  let list = leavingList().filter(x => x.i.over || !ack[ackKey(x)]);   // ถึงกำหนดแล้วเตือนเสมอ แม้เคยรับทราบ
  if (shownFor === tag || !list.length || document.querySelector('#modal.on')) return;
  shownFor = tag;
  const row = x => `<tr data-k="${esc(ackKey(x))}"><td><b>${esc(x.t.room)}</b></td><td>${esc(x.t.name)}<div class="note">${esc(x.t.phone || '')}</div></td>
    <td>${x.i.kind === 'notice' ? `แจ้งออก ${thDate(x.t.notice.date)}${x.t.notice.note ? `<div class="note">${esc(x.t.notice.note)}</div>` : ''}` : 'สิ้นสัญญา'}</td>
    <td><b>${thDate(x.i.date)}</b><br><span class="pill ${x.i.over ? 'bad' : 'warn'}">${x.i.over ? (x.i.kind === 'notice' ? 'ถึงกำหนดย้ายออกแล้ว' : 'ครบสัญญาแล้ว') + ' · ' : ''}${daysTxt(x.i)}</span></td>
    <td style="white-space:nowrap"><button class="btn sm" data-room="${esc(x.t.room)}">เปิดห้อง</button>${x.i.over ? '' : ' <button class="btn sm" data-ack title="ไม่ต้องเตือนห้องนี้อีก จนกว่าจะถึงกำหนด">✔ รับทราบ</button>'}</td></tr>`;
  const box = openModal(`<style>${CSS}</style><h3 class="lv-h">⚠️ ผู้เช่าใกล้ย้ายออก / สิ้นสัญญา (<span id="lv-n">${list.length}</span> ห้อง)</h3>
    <div class="scroll" style="max-height:52vh"><table class="tbl"><thead><tr><th>ห้อง</th><th>ผู้เช่า</th><th>เรื่อง</th><th>กำหนด</th><th></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>
    <p class="note">✔ รับทราบ = ไม่เตือนห้องนี้อีกจนกว่าจะถึงกำหนด · ปิด = เตือนใหม่เมื่อเข้าโปรแกรมครั้งหน้า</p>
    <div class="form-acts"><button class="btn pri" id="lv-x">ปิด</button></div>`, { wide: true, sticky: true });
  box.classList.add('lv-blink');
  return new Promise(res => {
    document.addEventListener('modal-closed', () => { box.classList.remove('lv-blink'); res(); }, { once: true });
    box.querySelector('#lv-x').onclick = closeModal;
    box.querySelectorAll('[data-room]').forEach(b => b.onclick = () => { closeModal(); document.dispatchEvent(new CustomEvent('app-nav', { detail: { id: 'floorplan', arg: { room: b.dataset.room } } })); });
    box.querySelectorAll('[data-ack]').forEach(b => b.onclick = async () => {
      const tr = b.closest('tr'); b.disabled = true;
      ack[tr.dataset.k] = M.isoDay(); await db.meta(metaKey(), ack);
      list = list.filter(x => ackKey(x) !== tr.dataset.k); tr.remove();
      if (!list.length) return closeModal();
      box.querySelector('#lv-n').textContent = list.length;
    });
  });
}
