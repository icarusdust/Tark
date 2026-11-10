import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import {
  INVITE_ROLES, ROLES, ROLE_INFO, formatDate, isEmail, type InviteCreated, type InviteRole, type Role, type TeamInvite, type TeamMember,
} from '@smartbills/shared';
import { Avatar, ConfirmButton, Icon, PageMotion, PageState, ease, riseItem, staggerList } from '../components/ui';
import { useToast } from '../components/Toast';
import {
  useCan, useCompany, useInvite, useLeaveCompany, useMe, useRemoveMember, useResendInvite, useRevokeInvite, useRole, useSetMemberRole,
  useTeam,
} from '../lib/queries';

const ABILITIES: [string, Role[]][] = [
  ['View invoices, clients, items and company details', ['owner', 'admin', 'accountant', 'viewer']],
  ['Download PDFs', ['owner', 'admin', 'accountant', 'viewer']],
  ['Create, edit and send invoices; mark them paid', ['owner', 'admin', 'accountant']],
  ['Add and edit clients and items', ['owner', 'admin', 'accountant']],
  ['Edit company details, logo and bank accounts', ['owner', 'admin']],
  ['Invite people and change roles', ['owner', 'admin']],
  ['Delete the company', ['owner']],
];

export function TeamPage() {
  const { data: team, error } = useTeam();
  const company = useCompany().data;
  const me = useMe().data!;
  const myRole = useRole();
  const manage = useCan('team.manage');
  const [created, setCreated] = useState<InviteCreated | null>(null);

  return (
    <PageMotion>
      <div className="page-head">
        <div>
          <h2>Team</h2>
          <p>
            People who can open {company?.name ?? 'this company'}. Each person signs in with their own account, and their role decides
            what they can change.
          </p>
        </div>
      </div>

      {!team ? (
        <PageState error={error} />
      ) : (
        <div className="team">
          <motion.div className="team-main" variants={staggerList} initial="hidden" animate="show">
            <motion.div className="sec" variants={riseItem}>
              <h3>Members <span className="count">{team.members.length}</span></h3>
              <div className="mlist">
                <AnimatePresence initial={false}>
                  {team.members.map((m) => (
                    <MemberRow key={m.userId} m={m} you={m.userId === me.user.id} manage={manage} />
                  ))}
                </AnimatePresence>
              </div>
            </motion.div>

            <AnimatePresence initial={false}>
              {team.invites.length > 0 && (
                <motion.div
                  key="invites" className="sec" layout
                  initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }}
                >
                  <h3>Waiting to accept <span className="count">{team.invites.length}</span></h3>
                  <div className="mlist">
                    <AnimatePresence initial={false}>
                      {team.invites.map((i) => <InviteRow key={i.id} i={i} manage={manage} onLink={setCreated} />)}
                    </AnimatePresence>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {myRole && myRole !== 'owner' && <LeaveCard role={myRole} companyName={company?.name ?? 'this company'} />}
          </motion.div>

          <motion.div className="team-side" variants={staggerList} initial="hidden" animate="show">
            {manage ? (
              <InviteForm created={created} onCreated={setCreated} />
            ) : (
              <motion.div className="sec" variants={riseItem}>
                <h3>Your access</h3>
                <p className="access"><RoleChip role={myRole ?? 'viewer'} /> {ROLE_INFO[myRole ?? 'viewer'].summary}</p>
                <p className="hint">Only the owner or an admin can invite people or change roles.</p>
              </motion.div>
            )}
            <motion.div className="sec" variants={riseItem}>
              <h3>What each role can do</h3>
              <div className="rtable" role="table" aria-label="Role permissions">
                <div className="rt-row head" role="row">
                  <span role="columnheader" />
                  {ROLES.map((r) => <span key={r} role="columnheader" className={r === myRole ? 'me' : ''}>{ROLE_INFO[r].label}</span>)}
                </div>
                {ABILITIES.map(([label, roles], i) => (
                  <motion.div
                    key={label} className="rt-row" role="row"
                    initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.04, duration: 0.3, ease }}
                  >
                    <span role="cell">{label}</span>
                    {ROLES.map((r) => (
                      <span key={r} role="cell" className={`${roles.includes(r) ? 'yes' : 'no'} ${r === myRole ? 'me' : ''}`} aria-label={roles.includes(r) ? 'Yes' : 'No'}>
                        {roles.includes(r) ? '✓' : '–'}
                      </span>
                    ))}
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        </div>
      )}
    </PageMotion>
  );
}

export function RoleChip({ role }: { role: Role }) {
  return <span className={`role-chip ${role}`}>{ROLE_INFO[role].label}</span>;
}

const rowMotion = {
  layout: true,
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: 'auto' },
  exit: { opacity: 0, height: 0 },
  transition: { duration: 0.3, ease },
} as const;

function MemberRow({ m, you, manage }: { m: TeamMember; you: boolean; manage: boolean }) {
  const setRole = useSetMemberRole();
  const remove = useRemoveMember();
  const toast = useToast();
  const editable = manage && m.role !== 'owner' && !you;
  return (
    <motion.div className="mrow" {...rowMotion}>
      <div className="mrow-in">
        <Avatar name={m.name} />
        <div className="who">
          <b>{m.name}{you && <span className="you">You</span>}</b>
          <span>{m.email}</span>
        </div>
        <span className="since">{m.role === 'owner' ? 'Created the company' : `Joined ${formatDate(m.joinedAt)}`}</span>
        {editable ? (
          <select
            className="in role-select"
            aria-label={`Role for ${m.name}`}
            value={m.role}
            disabled={setRole.isPending}
            onChange={(e) => {
              // read it now - by the time the save finishes the select shows the old value again
              const role = e.target.value as InviteRole;
              setRole.mutate({ userId: m.userId, role }, {
                onSuccess: () => toast(`${m.name} is now ${ROLE_INFO[role].label}`),
                onError: (err) => toast(err.message),
              });
            }}
          >
            {INVITE_ROLES.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
          </select>
        ) : (
          <RoleChip role={m.role} />
        )}
        {editable ? (
          <ConfirmButton
            className="small"
            label="Remove"
            confirmLabel="Confirm"
            onConfirm={() => remove.mutate(m.userId, { onSuccess: () => toast(`${m.name} removed`), onError: (e) => toast(e.message) })}
          />
        ) : (
          <span className="mrow-pad" />
        )}
      </div>
    </motion.div>
  );
}

function InviteRow({ i, manage, onLink }: { i: TeamInvite; manage: boolean; onLink: (c: InviteCreated) => void }) {
  const resend = useResendInvite();
  const revoke = useRevokeInvite();
  const toast = useToast();
  const expired = Date.parse(i.expiresAt) < Date.now();
  return (
    <motion.div className="mrow" {...rowMotion}>
      <div className="mrow-in">
        <div className="avatar pending" aria-hidden="true"><Icon.send /></div>
        <div className="who">
          <b>{i.email}</b>
          <span>Invited by {i.invitedBy} · {expired ? 'link expired' : `link valid until ${formatDate(i.expiresAt)}`}</span>
        </div>
        <span className="since" />
        <RoleChip role={i.role} />
        {manage ? (
          <span className="mrow-acts">
            <button
              type="button" className="btn small" disabled={resend.isPending}
              onClick={() => resend.mutate(i.id, { onSuccess: (r) => { onLink(r); toast(r.emailed ? `Sent again to ${i.email}` : 'New link ready'); }, onError: (e) => toast(e.message) })}
            >
              {expired ? 'New link' : 'Resend'}
            </button>
            <ConfirmButton
              className="small" label="Withdraw" confirmLabel="Confirm"
              onConfirm={() => revoke.mutate(i.id, { onSuccess: () => toast('Invitation withdrawn'), onError: (e) => toast(e.message) })}
            />
          </span>
        ) : (
          <span className="mrow-pad" />
        )}
      </div>
    </motion.div>
  );
}

function InviteForm({ created, onCreated }: { created: InviteCreated | null; onCreated: (c: InviteCreated | null) => void }) {
  const invite = useInvite();
  const toast = useToast();
  const shake = useAnimationControls();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('accountant');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const fail = (msg: string) => {
      setError(msg);
      void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
    };
    if (!isEmail(email)) return fail('Enter the email address they’ll sign in with.');
    setError('');
    invite.mutate({ email: email.trim(), role }, {
      onSuccess: (r) => {
        onCreated(r);
        setEmail('');
        toast(r.emailed ? `Invitation sent to ${r.invite.email}` : 'Invitation created');
      },
      onError: (err) => fail(err.message),
    });
  };

  return (
    <motion.form className="sec invite" variants={riseItem} onSubmit={submit} animate={shake} noValidate>
      <h3>Invite someone</h3>
      <label className="f">Email
        <input className="in" id="invite-email" type="email" autoComplete="off" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <div className="f" role="radiogroup" aria-label="Role">
        Role
        <div className="role-pick">
          {INVITE_ROLES.map((r) => (
            <motion.button
              key={r} type="button" role="radio" aria-checked={role === r} className={`role-opt ${role === r ? 'on' : ''}`}
              onClick={() => setRole(r)} whileTap={{ scale: 0.98 }}
            >
              {role === r && <motion.span layoutId="role-ring" className="role-ring" transition={{ type: 'spring', stiffness: 420, damping: 32 }} />}
              <b>{ROLE_INFO[r].label}</b>
              <span>{ROLE_INFO[r].summary}</span>
            </motion.button>
          ))}
        </div>
      </div>
      <AnimatePresence>
        {error && (
          <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      <button type="submit" className="btn primary" disabled={invite.isPending}>
        <Icon.send />{invite.isPending ? 'Sending…' : 'Send invitation'}
      </button>

      <AnimatePresence>
        {created && (
          <motion.div
            key={created.link} className="invite-link"
            initial={{ opacity: 0, y: 8, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease }}
          >
            <div className="invite-link-in">
              <p>
                {created.emailed
                  ? <>Emailed to <b>{created.invite.email}</b>. You can also send them this link:</>
                  : <>Email isn’t set up on this server, so send <b>{created.invite.email}</b> this link yourself:</>}
              </p>
              <CopyField value={created.link} />
              <p className="hint" style={{ marginTop: 6 }}>It only works for {created.invite.email}, once, for 14 days.</p>
              <button type="button" className="link" onClick={() => onCreated(null)}>Hide</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.form>
  );
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      (document.getElementById('invite-link') as HTMLInputElement | null)?.select();
    }
  };
  return (
    <div className="copy-field">
      <input className="in mono" id="invite-link" readOnly value={value} onFocus={(e) => e.target.select()} />
      <button type="button" className="btn small" onClick={copy}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={String(copied)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            {copied ? 'Copied' : 'Copy'}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

function LeaveCard({ role, companyName }: { role: Role; companyName: string }) {
  const leave = useLeaveCompany();
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <motion.div className="sec danger-zone" variants={riseItem}>
      <h3>Leave company</h3>
      <p className="hint" style={{ marginTop: 0 }}>
        You’re in {companyName} as {ROLE_INFO[role].label}.
        If you leave, you’ll need a new invitation to get back in.
      </p>
      <ConfirmButton
        label="Leave company"
        confirmLabel={`Yes, leave ${companyName}`}
        onConfirm={() =>
          leave.mutate(undefined, {
            onSuccess: () => { toast(`You left ${companyName}`); navigate('/app', { replace: true }); },
            onError: (e) => toast(e.message),
          })
        }
      />
    </motion.div>
  );
}
