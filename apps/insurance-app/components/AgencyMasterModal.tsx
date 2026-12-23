'use client';

import React, { useState, useEffect, useRef } from 'react';
import { confirmDiscard, useModalDialog } from '@/hooks/useModalDialog';
import type { AgencyMaster } from '@/types';
import {
  fetchAgencyMasters,
  createAgencyMaster as apiCreate,
  updateAgencyMaster as apiUpdate,
  deleteAgencyMaster as apiDelete,
} from '@/lib/api';
import { X, Plus, Trash2, Pencil, Check, Building2 } from 'lucide-react';
import AgencyLogoPicker from '@/components/AgencyLogoPicker';

interface AgencyMasterModalProps {
  onClose: () => void;
}

const EMPTY_FORM: Omit<AgencyMaster, 'id'> = { name: '', representative: '', phone: '' };

const AgencyMasterModal: React.FC<AgencyMasterModalProps> = ({ onClose }) => {
  const [masters, setMasters] = useState<AgencyMaster[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Omit<AgencyMaster, 'id'>>(EMPTY_FORM);
  const [newForm, setNewForm] = useState<Omit<AgencyMaster, 'id'>>(EMPTY_FORM);
  const [showNewForm, setShowNewForm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const editingMaster = masters.find(master => master.id === editingId);
  const hasChanges = (showNewForm && Object.values(newForm).some(Boolean))
    || Boolean(editingMaster && (
      editForm.name !== editingMaster.name
      || editForm.representative !== editingMaster.representative
      || editForm.phone !== editingMaster.phone
      || (editForm.logoDataUrl ?? '') !== (editingMaster.logoDataUrl ?? '')
    ));
  const handleClose = () => {
    if (confirmDiscard(hasChanges)) onClose();
  };
  useModalDialog(dialogRef, handleClose);

  useEffect(() => {
    fetchAgencyMasters()
      .then(setMasters)
      .catch(() => setError('読み込みに失敗しました'))
      .finally(() => setIsLoading(false));
  }, []);

  const handleCreate = async () => {
    if (!newForm.name || !newForm.representative || !newForm.phone) {
      setError('全項目を入力してください');
      return;
    }
    try {
      const created = await apiCreate(newForm);
      setMasters([...masters, created]);
      setNewForm(EMPTY_FORM);
      setShowNewForm(false);
      setError(null);
    } catch {
      setError('追加に失敗しました');
    }
  };

  const handleStartEdit = (master: AgencyMaster) => {
    setEditingId(master.id);
    setEditForm({ name: master.name, representative: master.representative, phone: master.phone, logoDataUrl: master.logoDataUrl });
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    if (!editForm.name || !editForm.representative || !editForm.phone) {
      setError('全項目を入力してください');
      return;
    }
    try {
      const updated = await apiUpdate(editingId, editForm);
      setMasters(masters.map(m => m.id === editingId ? updated : m));
      setEditingId(null);
      setError(null);
    } catch {
      setError('更新に失敗しました');
    }
  };

  const handleDelete = async ({ id, name }: AgencyMaster) => {
    if (!window.confirm(`代理店マスター「${name}」を削除しますか？\n元に戻せません。`)) return;
    try {
      await apiDelete(id);
      setMasters(masters.filter(m => m.id !== id));
      setError(null);
    } catch {
      setError('削除に失敗しました');
    }
  };

  const hasRows = masters.length > 0 || showNewForm;

  return (
    <div className="form-overlay">
      <div ref={dialogRef} tabIndex={-1} className="form-container agency-master-modal" role="dialog" aria-modal="true" aria-labelledby="agency-master-title">
        <div className="modal-header">
          <div className="title-with-icon">
            <Building2 className="icon" />
            <h3 id="agency-master-title">代理店マスター管理</h3>
          </div>
          <button type="button" className="close-btn" onClick={handleClose} aria-label="閉じる"><X size={20} /></button>
        </div>

        {error && (
          <div className="error-banner" style={{ margin: '0 0 1rem' }}>
            <span>{error}</span>
            <button onClick={() => setError(null)} className="error-close-btn" aria-label="エラーを閉じる">&times;</button>
          </div>
        )}

        {isLoading ? (
          <div className="am-empty">読み込み中...</div>
        ) : (
          <>
            {!hasRows ? (
              <div className="am-empty">
                <Building2 size={36} strokeWidth={1.2} />
                <p>代理店マスターがありません</p>
                <span>「代理店を追加」から登録してください</span>
              </div>
            ) : (
              <div className="am-table-wrap">
                <table className="am-table">
                  <thead>
                    <tr>
                      <th>代理店名</th>
                      <th>取扱者</th>
                      <th>電話番号</th>
                      <th className="am-th-logo">ロゴ</th>
                      <th className="am-th-actions">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {masters.map(master => (
                      <tr key={master.id}>
                        {editingId === master.id ? (
                          <>
                            <td><input type="text" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} placeholder="代理店名" /></td>
                            <td><input type="text" value={editForm.representative} onChange={e => setEditForm({ ...editForm, representative: e.target.value })} placeholder="取扱者" /></td>
                            <td><input type="text" value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} placeholder="電話番号" /></td>
                            <td>
                              <AgencyLogoPicker
                                variant="compact"
                                value={editForm.logoDataUrl}
                                onChange={logoDataUrl => { setEditForm(current => ({ ...current, logoDataUrl })); setError(null); }}
                                onError={setError}
                              />
                            </td>
                            <td>
                              <div className="am-actions">
                                <button type="button" className="am-icon-btn am-icon-save" onClick={handleSaveEdit} title="保存"><Check size={15} /></button>
                                <button type="button" className="am-icon-btn" onClick={() => setEditingId(null)} title="キャンセル"><X size={15} /></button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td>{master.name}</td>
                            <td>{master.representative}</td>
                            <td>{master.phone}</td>
                            <td>
                              {master.logoDataUrl ? (
                                <span className="am-logo-thumb">
                                  {/* data URL なので next/image の最適化は使えない */}
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={master.logoDataUrl} alt={`${master.name}のロゴ`} />
                                </span>
                              ) : (
                                <span className="am-logo-none">—</span>
                              )}
                            </td>
                            <td>
                              <div className="am-actions">
                                <button type="button" className="am-icon-btn" onClick={() => handleStartEdit(master)} title="編集"><Pencil size={14} /></button>
                                <button type="button" className="am-icon-btn am-icon-danger" onClick={() => handleDelete(master)} title="削除"><Trash2 size={14} /></button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                    {showNewForm && (
                      <tr className="am-new-row">
                        <td><input type="text" value={newForm.name} onChange={e => setNewForm({ ...newForm, name: e.target.value })} placeholder="代理店名" autoFocus /></td>
                        <td><input type="text" value={newForm.representative} onChange={e => setNewForm({ ...newForm, representative: e.target.value })} placeholder="取扱者" /></td>
                        <td><input type="text" value={newForm.phone} onChange={e => setNewForm({ ...newForm, phone: e.target.value })} placeholder="電話番号" /></td>
                        <td>
                          <AgencyLogoPicker
                            variant="compact"
                            value={newForm.logoDataUrl}
                            onChange={logoDataUrl => { setNewForm(current => ({ ...current, logoDataUrl })); setError(null); }}
                            onError={setError}
                          />
                        </td>
                        <td>
                          <div className="am-actions">
                            <button type="button" className="am-icon-btn am-icon-save" onClick={handleCreate} title="追加"><Check size={15} /></button>
                            <button type="button" className="am-icon-btn" onClick={() => { setShowNewForm(false); setNewForm(EMPTY_FORM); }} title="キャンセル"><X size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {!showNewForm && (
              <button type="button" className="am-add-btn" onClick={() => setShowNewForm(true)}>
                <Plus size={15} /> 代理店を追加
              </button>
            )}
          </>
        )}

        <div className="am-footer">
          <button type="button" className="am-close-btn" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
};

export default AgencyMasterModal;
