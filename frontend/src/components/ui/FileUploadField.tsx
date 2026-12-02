import React, { useEffect, useId, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { FormField } from './FormField';

export interface FileUploadFieldProps {
  label: string;
  accept?: string;
  allowedMimeTypes?: string[];
  maxSizeMb?: number;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  showImagePreview?: boolean;
  onFileSelect: (file: File | null) => void;
}

const DEFAULT_ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export const FileUploadField: React.FC<FileUploadFieldProps> = ({
  label,
  accept = '.pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx',
  allowedMimeTypes = DEFAULT_ALLOWED_MIMES,
  maxSizeMb = 10,
  required = false,
  disabled = false,
  error,
  helperText,
  showImagePreview = true,
  onFileSelect,
}) => {
  const fieldId = useId();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localError, setLocalError] = useState<string>('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (!file) {
      setSelectedFile(null);
      setLocalError('');
      onFileSelect(null);
      return;
    }

    if (file.size > maxSizeMb * 1024 * 1024) {
      setLocalError(`File exceeds the ${maxSizeMb} MB size limit.`);
      setSelectedFile(null);
      onFileSelect(null);
      e.target.value = '';
      return;
    }

    if (allowedMimeTypes.length > 0 && file.type && !allowedMimeTypes.includes(file.type)) {
      setLocalError('Unsupported file format. SVG, HTML, and executable files are not allowed.');
      setSelectedFile(null);
      onFileSelect(null);
      e.target.value = '';
      return;
    }

    setLocalError('');
    setSelectedFile(file);
    if (showImagePreview && file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    }
    onFileSelect(file);
  };

  const handleClear = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setLocalError('');
    onFileSelect(null);
  };

  return (
    <FormField
      label={label}
      htmlFor={fieldId}
      required={required}
      error={error || localError || undefined}
      helperText={helperText || `Maximum size: ${maxSizeMb} MB`}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '8px 12px',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--surface-card)',
        }}
      >
        <Upload size={16} strokeWidth={1.75} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} aria-hidden="true" />
        <input
          id={fieldId}
          type="file"
          accept={accept}
          disabled={disabled}
          onChange={handleFileChange}
          style={{ fontSize: 'var(--text-xs)', flex: 1, minWidth: 0 }}
        />
        {selectedFile && (
          <button
            type="button"
            className="ax-btn ax-btn-ghost ax-btn-icon ax-btn-sm"
            aria-label="Remove selected file"
            onClick={handleClear}
          >
            <X size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {selectedFile && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
          {previewUrl && (
            <img
              src={previewUrl}
              alt="Selected preview"
              style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--border-subtle)' }}
            />
          )}
          <span className="ax-helper">
            {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
          </span>
        </div>
      )}
    </FormField>
  );
};

export default FileUploadField;

