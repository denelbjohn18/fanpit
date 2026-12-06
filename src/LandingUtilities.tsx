import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, EnvelopeSimple, GearSix, X } from '@phosphor-icons/react'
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

function Contact() {
  return (
    <div className="landing-dialog-section">
      <p>Use the Connect section of my portfolio to send suggestions, feedback, or bug reports.</p>
      <a className="button button-primary" href="https://www.denelbjohn.in/" target="_blank" rel="noreferrer">
        Open portfolio <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </div>
  )
}

export function LandingDialog({ panel, onClose, profile, skipAnimation, onSkipAnimationChange, onDelete }: {
  panel: LandingPanel
  onClose: () => void
  profile: Festival | 'loading' | 'unavailable'
  skipAnimation: boolean
  onSkipAnimationChange: (value: boolean) => void
  onDelete: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const cancelDeleteButton = useRef<HTMLButtonElement>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleteStatus, setDeleteStatus] = useState('')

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

  async function deleteData() {
    if (deleting) return
    setDeleting(true)
    setDeleteError('')
    try {
      await onDelete()
      cancelDelete()
      setDeleteStatus('Your Fan Pit data was deleted.')
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete your data. Try again.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <dialog ref={dialog} className="confirm-dialog landing-dialog" aria-labelledby="landing-dialog-title"
      onCancel={event => {
        event.preventDefault()
        if (deleting) return
        if (confirmDelete) cancelDelete()
        else closeDialog()
      }}>
      <header className="confirm-heading">
        <h2 id="landing-dialog-title">{panel === 'contact' ? 'Contact' : 'Settings'}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={closeDialog} disabled={deleting}>
          <X size={21} aria-hidden="true" />
        </button>
      </header>
      {panel === 'contact' ? <Contact /> : (
        <>
          <section className="landing-dialog-section" aria-labelledby="landing-profile-heading">
            <h3 id="landing-profile-heading">Your profile</h3>
            {profile === 'loading' ? <p role="status">Loading your profile…</p>
              : profile === 'unavailable' ? <p>Couldn’t load your profile.</p>
                : <dl>
                    <dt>Display name</dt><dd>{profile.name ?? 'Not set'}</dd>
                    <dt>Artist cards</dt><dd>{profile.entries.length}</dd>
                  </dl>}
          </section>
          <section className="landing-dialog-section" aria-labelledby="landing-preferences-heading">
            <h3 id="landing-preferences-heading">Preferences</h3>
            <label className="landing-motion-preference">
              <input type="checkbox" checked={skipAnimation} disabled={deleting} onChange={event => onSkipAnimationChange(event.target.checked)} />
              Skip entrance animation
            </label>
          </section>
          <section className="landing-dialog-section" aria-labelledby="landing-data-heading">
            <h3 id="landing-data-heading">Your data</h3>
            <p>Delete your cards, reports, and settings linked to this browser.</p>
            <button type="button" ref={deleteButton} className="button button-outline landing-delete" aria-expanded={confirmDelete}
              disabled={deleting} onClick={() => {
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
                <p>This permanently removes your cards and reports from the festival and resets your Fan Pit settings.</p>
                {deleteError && <p className="inline-error" role="alert">{deleteError}</p>}
                <div className="confirm-actions">
                  <button type="button" ref={cancelDeleteButton} className="button button-outline" onClick={cancelDelete} disabled={deleting}>Cancel</button>
                  <button type="button" className="button landing-delete-confirm-button" onClick={() => void deleteData()} disabled={deleting}>
                    {deleting ? 'Deleting…' : 'Permanently delete'}
                  </button>
                </div>
              </div>
            )}
            {deleteStatus && <p role="status">{deleteStatus}</p>}
          </section>
        </>
      )}
    </dialog>
  )
}
