'use client';

import { useMemo, useState } from 'react';
import { postApi } from '@/lib/api-client';
import { useLanguage, useL } from '@/lib/language-context';
import { usePortal, type Job } from '@/lib/portal/use-portal';
import { useBalance, useInvalidatePortal } from '@/lib/portal/queries';
import { MIN_WITHDRAWAL, splitTax } from '@/lib/portal/tax';
import { CreatorShell } from '../shell';
import { Modal, Notice, Pill, SectionHead, baht, cx, formatDay, useToast } from '../ui';

const MONTHS = {
  th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const MIX_COLORS = ['#7c3aed', '#111827', '#c4b5fd', '#16a34a', '#d97706'];

type Row = {
  key: string;
  ref: string;
  title: string;
  sub: string;
  platform: string;
  date: string | undefined;
  status: { tone: 'green' | 'amber' | 'blue' | 'gray' | 'red'; text: string };
  amount: number;
  job?: Job;
  withdrawalId?: string;
};

/** When a job's fee was earned: its approval date, else when it started. */
function earnedAt(job: Job) {
  return job.latest?.approvedAt ?? job.latest?.reviewedAt ?? job.engagement.createdAt;
}

export function CreatorEarnings() {
  const L = useL();
  const { lang } = useLanguage();
  const portal = usePortal();
  const { data, isLoading, error: loadError } = useBalance();
  const [filter, setFilter] = useState('all');
  const [receipt, setReceipt] = useState<Row | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());

  const balance = data?.balance;
  const paidJobs = portal.jobs.filter(job => job.fee > 0);
  const completed = paidJobs.filter(job => job.engagement.status === 'completed');
  const completedThisMonth = completed.filter(job => {
    const date = new Date(earnedAt(job));
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  }).length;
  const platformOf = (job: Job) => job.latest?.platform ?? job.campaign.targetPlatforms[0] ?? 'Other';

  const mix = useMemo(() => {
    const totals = new Map<string, number>();
    for (const job of completed) totals.set(platformOf(job), (totals.get(platformOf(job)) ?? 0) + job.fee);
    const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
    return { total, items: [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name, value], index) => ({ name, value, share: total ? value / total : 0, color: MIX_COLORS[index % MIX_COLORS.length] })) };
  }, [completed]); // eslint-disable-line react-hooks/exhaustive-deps

  const year = now.getFullYear();
  const monthly = useMemo(() => {
    const values = Array.from({ length: 12 }, () => 0);
    for (const job of completed) {
      const date = new Date(earnedAt(job));
      if (date.getFullYear() === year) values[date.getMonth()] += job.fee;
    }
    return values;
  }, [completed, year]);
  const ytd = monthly.reduce((sum, value) => sum + value, 0);

  const rows: Row[] = [
    ...paidJobs.map(job => ({
      key: `job-${job.engagement.id}`,
      ref: `#RK-${job.engagement.id.slice(0, 6).toUpperCase()}`,
      title: job.campaign.brand,
      sub: job.campaign.title,
      platform: platformOf(job),
      date: job.engagement.status === 'completed' ? earnedAt(job) : job.deadline,
      status: job.engagement.status === 'completed'
        ? { tone: 'green' as const, text: L('ได้รับแล้ว', 'Earned') }
        : { tone: 'amber' as const, text: L('รอปิดงาน', 'Pending') },
      amount: job.fee,
      job,
    })),
    ...(data?.withdrawals ?? []).map(withdrawal => ({
      key: `wd-${withdrawal.id}`,
      ref: `#WD-${withdrawal.id.slice(0, 6).toUpperCase()}`,
      title: L('ถอนเงินเข้า PromptPay', 'Withdrawal to PromptPay'),
      sub: `${withdrawal.account_name} · ${withdrawal.promptpay_id}`,
      platform: 'PromptPay',
      date: withdrawal.processed_at ?? withdrawal.requested_at,
      status: withdrawal.status === 'paid'
        ? { tone: 'green' as const, text: L('โอนแล้ว', 'Paid') }
        : withdrawal.status === 'rejected'
          ? { tone: 'red' as const, text: L('ไม่อนุมัติ', 'Rejected') }
          : { tone: 'blue' as const, text: L('กำลังดำเนินการ', 'Processing') },
      amount: -withdrawal.amount,
      withdrawalId: withdrawal.id,
    })),
  ].sort((a, b) => new Date(b.date ?? 0).getTime() - new Date(a.date ?? 0).getTime());
  const filters = ['all', ...Array.from(new Set(rows.map(row => row.platform)))];
  const visible = rows.filter(row => filter === 'all' || row.platform === filter);

  return (
    <CreatorShell page="earnings">
      {loadError && <Notice tone="error">{loadError instanceof Error ? loadError.message : L('โหลดรายได้ไม่สำเร็จ', 'Could not load earnings.')}</Notice>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
        <button type="button" className="btn btn-brand" disabled={!balance || balance.available < MIN_WITHDRAWAL || balance.openRequest} onClick={() => setWithdrawOpen(true)}>
          {L('ถอนเงิน', 'Withdraw')}
        </button>
      </div>
      {balance?.openRequest && <Notice tone="info">{L('มีคำขอถอนเงินกำลังดำเนินการ ทีมงานจะโอนเข้า PromptPay และแจ้งเตือนเมื่อเสร็จ', 'A withdrawal is being processed. The team will transfer it to your PromptPay and notify you.')}</Notice>}

      <div className="earn-kpi-4">
        <div className="earn-kpi">
          <div className="kpi-v2-label">{L('รายได้รวม', 'Total Earned')}</div>
          <div className="earn-kpi-val num">{balance ? baht(balance.earned) : '—'}</div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--green-dark)' }}>{baht(ytd)} {L('ปีนี้', 'this year')}</div>
        </div>
        <div className="earn-kpi g">
          <div className="kpi-v2-label">{L('พร้อมถอน', 'Available Now')}</div>
          <div className="earn-kpi-val num">{balance ? baht(balance.available) : '—'}</div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--green-dark)' }}>{L('ถอนผ่าน PromptPay', 'Withdraw via PromptPay')}</div>
        </div>
        <div className="earn-kpi a">
          <div className="kpi-v2-label">{L('รอปิดงาน', 'Pending')}</div>
          <div className="earn-kpi-val num">{balance ? baht(balance.pending) : '—'}</div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--amber)' }}>{L(`${portal.activeJobs.filter(job => job.fee > 0).length} งานที่ยังไม่ปิด`, `${portal.activeJobs.filter(job => job.fee > 0).length} jobs in progress`)}</div>
        </div>
        <div className="earn-kpi b">
          <div className="kpi-v2-label">{L('งานที่เสร็จแล้ว', 'Completed Jobs')}</div>
          <div className="earn-kpi-val num">{completed.length} {L('งาน', completed.length === 1 ? 'Job' : 'Jobs')}</div>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--green-dark)' }}>+{completedThisMonth} {L('เดือนนี้', 'this month')}</div>
        </div>
      </div>

      <div className="charts-2">
        <div className="card">
          <div className="section-title">{L('สัดส่วนรายได้', 'Revenue Mix')}</div>
          {mix.total > 0 ? (
            <div className="donut-wrap">
              <Donut items={mix.items} total={mix.total} label={L('รวม', 'Total')} />
              <div className="donut-legend">
                {mix.items.map(item => (
                  <div key={item.name} className="dl-row">
                    <span className="dl-left"><span className="dl-dot" style={{ background: item.color }} />{item.name} ({Math.round(item.share * 100)}%)</span>
                    <strong className="num">{baht(item.value)}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="cal-mob-empty" style={{ display: 'block', marginTop: 12 }}>{L('ยังไม่มีรายได้จากงานที่ปิดแล้ว', 'No earnings from completed jobs yet')}</div>
          )}
        </div>
        <div className="card">
          <SectionHead title={L('แนวโน้มรายได้รายเดือน', 'Monthly Earnings Trend')} sub={L('คลิกที่จุดเพื่อดูรายได้แต่ละเดือน', 'Click any point to inspect monthly revenue')}>
            <Pill tone="brand">{MONTHS[lang][selectedMonth]}: {baht(monthly[selectedMonth])}</Pill>
          </SectionHead>
          <TrendChart values={monthly} labels={MONTHS[lang]} selected={selectedMonth} onSelect={setSelectedMonth} />
        </div>
      </div>

      <div className="card">
        <SectionHead title={L('ประวัติรายการ', 'Transaction History')} sub={L('คลิกที่รายการเพื่อดูใบเสร็จและภาษีหัก ณ ที่จ่าย 3%', 'Click any row to view receipt and 3% withholding tax')}>
          <div className="filter-pills">
            {filters.map(item => (
              <button key={item} type="button" className={cx('f-pill', filter === item && 'active')} onClick={() => setFilter(item)}>
                {item === 'all' ? L('ทั้งหมด', 'All') : item}
              </button>
            ))}
          </div>
        </SectionHead>
        <div className="table-wrap">
          <table className="tx-table">
            <thead>
              <tr>
                <th>{L('เลขที่', 'Ref')}</th>
                <th>{L('แคมเปญ & แบรนด์', 'Campaign & Brand')}</th>
                <th>{L('แพลตฟอร์ม', 'Platform')}</th>
                <th>{L('วันที่', 'Date')}</th>
                <th>{L('สถานะ', 'Status')}</th>
                <th style={{ textAlign: 'right' }}>{L('จำนวนเงิน', 'Amount')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.key} onClick={() => setReceipt(row)}>
                  <td className="num" style={{ fontWeight: 700, color: 'var(--text-2)' }}>{row.ref}</td>
                  <td>
                    <div style={{ fontWeight: 800 }}>{row.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--cp-muted)' }}>{row.sub}</div>
                  </td>
                  <td><Pill tone="gray">{row.platform}</Pill></td>
                  <td style={{ color: 'var(--text-2)' }}>{row.status.text === L('รอปิดงาน', 'Pending') ? `${L('ประมาณ', 'Est.')} ` : ''}{formatDay(row.date, lang)}</td>
                  <td><Pill tone={row.status.tone} dot>{row.status.text}</Pill></td>
                  <td className="num" style={{ textAlign: 'right', fontWeight: 800 }}>{row.amount < 0 ? `−${baht(-row.amount)}` : baht(row.amount)}</td>
                </tr>
              ))}
              {!isLoading && visible.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--cp-muted)', padding: 28 }}>{L('ยังไม่มีรายการ', 'No transactions yet')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReceiptModal row={receipt} withdrawals={data?.withdrawals ?? []} onClose={() => setReceipt(null)} />
      {withdrawOpen && balance && <WithdrawModal available={balance.available} onClose={() => setWithdrawOpen(false)} />}
    </CreatorShell>
  );
}

function Donut({ items, total, label }: { items: { name: string; share: number; color: string }[]; total: number; label: string }) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <svg width="128" height="128" viewBox="0 0 128 128" role="img" aria-label={label} style={{ flexShrink: 0 }}>
      <circle cx="64" cy="64" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth="18" />
      {items.map(item => {
        const length = item.share * circumference;
        const dash = `${Math.max(0, length - 2)} ${circumference}`;
        const node = (
          <circle key={item.name} cx="64" cy="64" r={radius} fill="none" stroke={item.color} strokeWidth="18"
            strokeDasharray={dash} strokeDashoffset={-offset} transform="rotate(-90 64 64)" />
        );
        offset += length;
        return node;
      })}
      <text x="64" y="62" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--text)">{total >= 1000 ? `฿${(total / 1000).toFixed(1)}K` : `฿${Math.round(total)}`}</text>
      <text x="64" y="78" textAnchor="middle" fontSize="10" fill="var(--cp-muted)">{label}</text>
    </svg>
  );
}

function TrendChart({ values, labels, selected, onSelect }: { values: number[]; labels: string[]; selected: number; onSelect: (index: number) => void }) {
  const width = 640;
  const height = 210;
  const padX = 26;
  const top = 18;
  const bottom = 170;
  const max = Math.max(...values, 1);
  const x = (index: number) => padX + (index * (width - padX * 2)) / (values.length - 1);
  const y = (value: number) => bottom - (value / max) * (bottom - top);
  const line = values.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(values.length - 1)},${bottom} L${x(0)},${bottom} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Monthly earnings" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="rk-earn-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#7c3aed" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1={padX} x2={width - padX} y1={bottom} y2={bottom} stroke="var(--border)" />
      <path d={area} fill="url(#rk-earn-fill)" />
      <path d={line} fill="none" stroke="#7c3aed" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {values.map((value, index) => (
        <g key={labels[index]} onClick={() => onSelect(index)} style={{ cursor: 'pointer' }}>
          <rect x={x(index) - 22} y={top - 10} width="44" height={height - top} fill="transparent" />
          <circle cx={x(index)} cy={y(value)} r={index === selected ? 8 : 5} fill={index === selected ? '#7c3aed' : '#fff'} stroke="#7c3aed" strokeWidth="2.5" />
          <text x={x(index)} y={height - 12} textAnchor="middle" fontSize="13" fontWeight={index === selected ? 800 : 500} fill={index === selected ? 'var(--text)' : 'var(--cp-muted)'}>{labels[index]}</text>
          <title>{`${labels[index]}: ฿${value.toLocaleString('en-US')}`}</title>
        </g>
      ))}
    </svg>
  );
}

function ReceiptModal({ row, withdrawals, onClose }: { row: Row | null; withdrawals: { id: string; amount: number; withholding_tax: number; net_amount: number; status: string; transfer_reference: string | null; note: string | null; requested_at: string; processed_at: string | null }[]; onClose: () => void }) {
  const L = useL();
  const { lang } = useLanguage();
  if (!row) return null;
  const withdrawal = row.withdrawalId ? withdrawals.find(item => item.id === row.withdrawalId) : undefined;
  const gross = withdrawal ? withdrawal.amount : row.amount;
  const tax = withdrawal ? withdrawal.withholding_tax : splitTax(gross).withholdingTax;
  const net = withdrawal ? withdrawal.net_amount : splitTax(gross).net;
  return (
    <Modal open onClose={onClose} title={`${L('ใบเสร็จ', 'Receipt')} ${row.ref}`}>
      <div className="brief-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        <div className="brief-box"><div className="l">{withdrawal ? L('รายการ', 'Item') : L('แบรนด์', 'Brand')}</div><div className="v">{row.title}</div></div>
        <div className="brief-box"><div className="l">{L('วันที่', 'Date')}</div><div className="v">{formatDay(row.date, lang)}</div></div>
        <div className="brief-box"><div className="l">{L('สถานะ', 'Status')}</div><div className="v"><Pill tone={row.status.tone} dot>{row.status.text}</Pill></div></div>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginBottom: 12 }}>{row.sub}</div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 14, display: 'grid', gap: 6, fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{withdrawal ? L('ยอดถอน', 'Withdrawal amount') : L('ค่าตอบแทน', 'Fee')}</span><strong className="num">{baht(gross)}</strong></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--cp-muted)' }}><span>{L('หัก ณ ที่จ่าย 3%', 'Withholding tax 3%')}</span><span className="num">−{baht(tax)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}><span>{L('รับสุทธิ', 'Net')}</span><strong className="num" style={{ color: 'var(--green-dark)' }}>{baht(net)}</strong></div>
      </div>
      {withdrawal?.transfer_reference && <p style={{ fontSize: 12.5, marginTop: 12 }}>{L('เลขอ้างอิงการโอน', 'Transfer reference')}: <strong>{withdrawal.transfer_reference}</strong></p>}
      {withdrawal?.note && <p style={{ fontSize: 12.5, marginTop: 8, color: withdrawal.status === 'rejected' ? 'var(--red)' : 'var(--text-2)' }}>{withdrawal.note}</p>}
      {!withdrawal && (
        <p style={{ fontSize: 11.5, color: 'var(--cp-muted)', marginTop: 12 }}>
          {L('ภาษีหัก ณ ที่จ่ายจะหักตอนถอนเงิน และออกหนังสือรับรอง (50 ทวิ) ให้ตามรอบภาษี', 'Withholding tax is deducted when you withdraw; a tax certificate (50 Tawi) is issued each tax period.')}
        </p>
      )}
    </Modal>
  );
}

function WithdrawModal({ available, onClose }: { available: number; onClose: () => void }) {
  const L = useL();
  const toast = useToast();
  const invalidate = useInvalidatePortal();
  const [amount, setAmount] = useState(String(Math.floor(available)));
  const [promptpay, setPromptpay] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = Number(amount.replace(/[,\s]/g, ''));
  const valid = Number.isFinite(value) && value >= MIN_WITHDRAWAL && value <= available;
  const { withholdingTax, net } = splitTax(valid ? value : 0);

  const submit = async () => {
    setError('');
    if (!valid) {
      setError(L(`ถอนได้ตั้งแต่ ${baht(MIN_WITHDRAWAL)} ถึง ${baht(available)}`, `Withdraw between ${baht(MIN_WITHDRAWAL)} and ${baht(available)}.`));
      return;
    }
    setBusy(true);
    try {
      await postApi('/api/portal/withdrawals', { amount: value, promptpayId: promptpay, accountName: name });
      await invalidate('balance');
      toast(L('ส่งคำขอถอนเงินแล้ว', 'Withdrawal requested'));
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : L('ส่งคำขอไม่สำเร็จ', 'Could not send the request.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={L('ถอนเงินเข้า PromptPay', 'Withdraw to PromptPay')}>
      <div className="field">
        <label htmlFor="wd-amount">{L('จำนวนเงิน (บาท)', 'Amount (THB)')} · {L('ถอนได้สูงสุด', 'up to')} {baht(available)}</label>
        <input id="wd-amount" className="input" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="wd-promptpay">{L('PromptPay (เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก)', 'PromptPay (10-digit mobile or 13-digit national ID)')}</label>
        <input id="wd-promptpay" className="input" inputMode="numeric" autoComplete="off" value={promptpay} onChange={event => setPromptpay(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="wd-name">{L('ชื่อบัญชี', 'Account holder name')}</label>
        <input id="wd-name" className="input" autoComplete="name" value={name} onChange={event => setName(event.target.value)} />
      </div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 12, display: 'grid', gap: 5, fontSize: 13, marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{L('ยอดถอน', 'Amount')}</span><span className="num">{baht(valid ? value : 0)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--cp-muted)' }}><span>{L('หัก ณ ที่จ่าย 3%', 'Withholding tax 3%')}</span><span className="num">−{baht(withholdingTax)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}><span>{L('ได้รับสุทธิ', 'You receive')}</span><span className="num" style={{ color: 'var(--green-dark)' }}>{baht(net)}</span></div>
      </div>
      <p style={{ fontSize: 11.5, color: 'var(--cp-muted)', marginBottom: 12 }}>
        {L('ทีมงาน RollerKluster จะโอนเงินเข้า PromptPay ของคุณ และแจ้งเตือนเมื่อโอนแล้ว', 'The RollerKluster team transfers it to your PromptPay and notifies you when it is sent.')}
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn btn-outline" onClick={onClose}>{L('ยกเลิก', 'Cancel')}</button>
        <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void submit()}>{busy ? L('กำลังส่ง…', 'Sending…') : L('ยืนยันถอนเงิน', 'Confirm Withdrawal')}</button>
      </div>
    </Modal>
  );
}
