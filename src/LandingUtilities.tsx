import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, ChatCircleDots, CheckCircle, EnvelopeSimple, GearSix, PaperPlaneTilt, X } from '@phosphor-icons/react'
import type { Festival } from './types'
import './landing-utilities.css'

export type LandingPanel = 'contact' | 'settings'

export function LandingActions({ onOpen }: { onOpen: (panel: LandingPanel) => void }) {
  return (
    <nav className="intro-utilities" aria-label="Fan Pit utilities">
      <button type="button" onClick={() => onOpen('contact')} aria-label="Contact" aria-haspopup="dialog">
        <EnvelopeSimple size={20} aria-hidden="true" /><span>Contact</span>
      </button>
      <button type="button" onClick={() => onOpen('settings')} aria-label="Settings" aria-haspopup="dialog">
        <GearSix size={20} aria-hidden="true" /><span>Settings</span>
      </button>
    </nav>
  )
}

function Contact({ sending, onSend }: {
  sending: boolean
  onSend: (message: string, submissionId: string) => Promise<void>
}) {
  const [view, setView] = useState<'options' | 'feedback' | 'sent'>('options')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const attempt = useRef<{ message: string, id: string } | null>(null)
  const feedbackOption = useRef<HTMLButtonElement>(null)
  const messageInput = useRef<HTMLTextAreaElement>(null)
  const confirmation = useRef<HTMLParagraphElement>(null)
  const restoreFocus = useRef(false)

  useLayoutEffect(() => {
    if (view === 'feedback') messageInput.current?.focus()
    else if (view === 'sent') confirmation.current?.focus()
    else if (restoreFocus.current) feedbackOption.current?.focus()
  }, [view])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = message.trim()
    if (!text || sending) return

    if (attempt.current?.message !== text) attempt.current = { message: text, id: crypto.randomUUID() }
    setError('')
    try {
      await onSend(text, attempt.current.id)
      attempt.current = null
      setMessage('')
      setView('sent')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t send your feedback. Try again.')
    }
  }

  if (view === 'options') return (
    <div className="landing-contact-options">
      <button type="button" className="landing-contact-option" ref={feedbackOption} onClick={() => setView('feedback')}
        aria-labelledby="landing-feedback-option" aria-describedby="landing-feedback-caption">
        <span className="landing-contact-icon"><ChatCircleDots size={22} aria-hidden="true" /></span>
        <span>
          <strong id="landing-feedback-option">Feedback or a Bug</strong>
          <span id="landing-feedback-caption">Something broken, confusing, or missing</span>
        </span>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
      <a className="landing-contact-option" href="https://www.denelbjohn.in/" target="_blank" rel="noreferrer"
        aria-labelledby="landing-contact-option" aria-describedby="landing-contact-caption">
        <span className="landing-contact-icon"><ArrowUpRight size={22} aria-hidden="true" /></span>
        <span>
          <strong id="landing-contact-option">Contact Me</strong>
          <span id="landing-contact-caption">Visit my portfolio to get in touch.</span>
        </span>
        <ArrowUpRight size={18} aria-hidden="true" />
      </a>
    </div>
  )

  return (
    <div className="landing-dialog-section">
      <button type="button" className="landing-back" disabled={sending} onClick={() => {
        restoreFocus.current = true
        setView('options')
      }}>
        <ArrowLeft size={16} aria-hidden="true" /> Back to Contact
      </button>
      {view === 'sent' ? (
        <p className="landing-feedback-confirmation" ref={confirmation} tabIndex={-1} role="status">
          <CheckCircle size={24} weight="fill" aria-hidden="true" /> Thanks for the feedback!
        </p>
      ) : (
        <form onSubmit={submit} className="landing-form">
          <label htmlFor="landing-feedback-message">Your feedback</label>
          <textarea id="landing-feedback-message" ref={messageInput} value={message} onChange={event => {
            setMessage(event.target.value)
            setError('')
          }} rows={4} required maxLength={900} disabled={sending}
            aria-describedby="landing-feedback-note" placeholder="What could be better?" />
          <p id="landing-feedback-note" className="landing-field-note">Your message is emailed to the festival creator.</p>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <button className="button button-primary" type="submit" disabled={sending || !message.trim()}>
            {sending ? 'Sending…' : 'Send feedback'} <PaperPlaneTilt size={17} aria-hidden="true" />
          </button>
        </form>
      )}
    </div>
  )
}

export function LandingDialog({ panel, onClose, profile, skipAnimation, onSkipAnimationChange, onSendFeedback, onRename, onDelete }: {
  panel: LandingPanel
  onClose: () => void
  profile: Festival | 'loading' | 'unavailable'
  skipAnimation: boolean
  onSkipAnimationChange: (value: boolean) => void
  onSendFeedback: (message: string, submissionId: string) => Promise<void>
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const cancelDeleteButton = useRef<HTMLButtonElement>(null)
  const [operation, setOperation] = useState<'rename' | 'delete' | 'feedback' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteStatus, setDeleteStatus] = useState('')
  const [draftName, setDraftName] = useState<string>()
  const [nameError, setNameError] = useState('')
  const [nameSaved, setNameSaved] = useState(false)
  const readyProfile = typeof profile === 'object' ? profile : null
  const displayName = draftName ?? readyProfile?.name ?? ''

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useLayoutEffect(() => {
    if (confirmDelete) cancelDeleteButton.current?.focus()
    else if (deleteStatus) deleteButton.current?.focus()
  }, [confirmDelete, deleteStatus])

  function closeDialog() {
    dialog.current?.close()
    onClose()
  }

  function cancelDelete() {
    setConfirmDelete(false)
    setDeleteError('')
    deleteButton.current?.focus()
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (operation || !readyProfile || !displayName.trim()) return

    setOperation('rename')
    setNameError('')
    setNameSaved(false)
    try {
      await onRename(displayName)
      setDraftName(undefined)
      setNameSaved(true)
    } catch (error) {
      setNameError(error instanceof Error ? error.message : 'Couldn’t save your display name. Try again.')
    } finally {
      setOperation(null)
    }
  }

  async function sendFeedback(message: string, submissionId: string) {
    setOperation('feedback')
    try {
      await onSendFeedback(message, submissionId)
    } finally {
      setOperation(null)
    }
  }

  async function deleteData() {
    if (operation) return
    setOperation('delete')
    setDeleteError('')
    try {
      await onDelete()
      setDraftName(undefined)
      setNameError('')
      setNameSaved(false)
      cancelDelete()
      setDeleteStatus('Your Fan Pit data was deleted.')
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete your data. Try again.')
    } finally {
      setOperation(null)
    }
  }

  return (
    <dialog ref={dialog} className="confirm-dialog landing-dialog" aria-labelledby="landing-dialog-title"
      onCancel={event => {
        event.preventDefault()
        if (operation) return
        if (confirmDelete) cancelDelete()
        else closeDialog()
      }}>
      <header className="confirm-heading">
        <h2 id="landing-dialog-title">{panel === 'contact' ? 'Contact' : 'Settings'}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={closeDialog} disabled={operation !== null}>
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      {panel === 'contact' ? <Contact sending={operation === 'feedback'} onSend={sendFeedback} /> : (
        <>
          <section className="landing-dialog-section" aria-labelledby="landing-profile-heading">
            <h3 id="landing-profile-heading">Your profile</h3>
            {profile === 'loading' ? <p role="status">Loading your profile…</p>
              : !readyProfile ? <p>Couldn’t load your profile.</p>
                : <>
                  <form className="landing-form" onSubmit={rename}>
                    <label htmlFor="landing-display-name">Display name</label>
                    <div className="landing-name-fields">
                      <input id="landing-display-name" value={displayName} placeholder="e.g. Mira"
                        required maxLength={72} autoComplete="off" disabled={operation !== null || confirmDelete}
                        aria-describedby="landing-name-note" onChange={event => {
                          setDraftName(event.target.value)
                          setNameError('')
                          setNameSaved(false)
                        }} />
                      <button type="submit" className="button button-primary"
                        disabled={operation !== null || confirmDelete || !displayName.trim() || (readyProfile.nameLocked && displayName === readyProfile.name)}>
                        {operation === 'rename' ? 'Saving…' : 'Save name'}
                      </button>
                    </div>
                    <p id="landing-name-note" className="landing-field-note">Appears on your existing and future artist cards.</p>
                    {nameError && <p className="inline-error" role="alert">{nameError}</p>}
                    {nameSaved && <p className="landing-success" role="status">Display name saved.</p>}
                  </form>
                  <dl className="landing-card-count"><dt>Artist cards</dt><dd>{readyProfile.entries.length}</dd></dl>
                </>}
          </section>
          <section className="landing-dialog-section" aria-labelledby="landing-preferences-heading">
            <h3 id="landing-preferences-heading">Preferences</h3>
            <label className="landing-motion-preference">
              <input type="checkbox" checked={skipAnimation} disabled={operation !== null} onChange={event => onSkipAnimationChange(event.target.checked)} />
              Skip entrance animation
            </label>
          </section>
          <section className="landing-dialog-section" aria-labelledby="landing-data-heading">
            <h3 id="landing-data-heading">Your data</h3>
            <p>Delete the profile, cards, reports, and settings linked to this browser.</p>
            <button type="button" ref={deleteButton} className="button button-outline landing-delete" aria-expanded={confirmDelete}
              disabled={operation !== null} onClick={() => {
                if (confirmDelete) cancelDelete()
                else {
                  setDeleteStatus('')
                  setConfirmDelete(true)
                }
              }}>
              Delete all data
            </button>
            {confirmDelete && (
              <div className="landing-delete-confirm">
                <p>This is permanent. Feedback already sent stays in the recipient’s inbox.</p>
                {deleteError && <p className="inline-error" role="alert">{deleteError}</p>}
                <div className="confirm-actions">
                  <button type="button" ref={cancelDeleteButton} className="button button-outline" onClick={cancelDelete} disabled={operation === 'delete'}>Cancel</button>
                  <button type="button" className="button landing-delete-confirm-button" onClick={() => void deleteData()} disabled={operation === 'delete'}>
                    {operation === 'delete' ? 'Deleting…' : 'Permanently delete'}
                  </button>
                </div>
              </div>
            )}
            {deleteStatus && <p className="landing-success" role="status">{deleteStatus}</p>}
          </section>
        </>
      )}
    </dialog>
  )
}
