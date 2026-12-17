import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { MessageCircle, Check, Copy, Download, ImagePlus, Upload, Trash2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatBRL, formatDateBR, whatsappLink } from '@/lib/cashback';
import { downloadBlobFile, imageExtensionFromMime } from '@/lib/birthdays';
import type { BlackReminder } from '@/lib/black';

interface Props {
  reminder: Pick<BlackReminder, 'customer_name' | 'customer_phone' | 'customer_document' | 'store_name' | 'last_purchase_at' | 'last_purchase_total' | 'purchase_count' | 'purchases_total'>;
  campaignLabel?: string;
  fileBaseName?: string;
  message: string;
  onMessageChange: (value: string) => void;
  imageUrl?: string | null;
  onAttachImage?: (file: File) => void | Promise<void>;
  onRemoveImage?: () => void | Promise<void>;
  uploadingImage?: boolean;
  attachSavesGlobally?: boolean;
  onMarkSent?: () => void;
  saving?: boolean;
  footer?: ReactNode;
  hideMessage?: boolean;
  sendDisabled?: boolean;
  markSentLabel?: string;
  messageLabel?: string;
}

const BlackReminderView = ({
  reminder: reminder,
  message,
  onMessageChange,
  imageUrl,
  onAttachImage,
  onRemoveImage,
  uploadingImage,
  attachSavesGlobally,
  onMarkSent,
  saving,
  footer,
  hideMessage = false,
  sendDisabled = false,
  markSentLabel = 'Mensagem enviada',
  messageLabel = 'Mensagem',
  campaignLabel = 'Black',
  fileBaseName = 'campanha-black-fio-de-gala',
}: Props) => {
  const waLink = whatsappLink(reminder.customer_phone, message);
  const fileRef = useRef<HTMLInputElement>(null);
  const cachedBlobRef = useRef<{ url: string; blob: Blob } | null>(null);
  const [copyingImage, setCopyingImage] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  useEffect(() => {
    if (!imageUrl) {
      cachedBlobRef.current = null;
      setCanShareFiles(false);
      return;
    }
    let cancelled = false;
    fetch(imageUrl)
      .then((response) => response.ok ? response.blob() : null)
      .then((blob) => {
        if (cancelled || !blob) return;
        cachedBlobRef.current = { url: imageUrl, blob };
        try {
          const file = new File([blob], `${fileBaseName}.${imageExtensionFromMime(blob.type)}`, {
            type: blob.type || 'image/png',
          });
          setCanShareFiles(Boolean(navigator.canShare?.({ files: [file] })));
        } catch {
          setCanShareFiles(false);
        }
      })
      .catch(() => { if (!cancelled) setCanShareFiles(false); });
    return () => { cancelled = true; };
  }, [imageUrl, fileBaseName]);

  const getImageBlob = async () => {
    if (!imageUrl) return null;
    if (cachedBlobRef.current?.url === imageUrl) return cachedBlobRef.current.blob;
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error('Falha ao carregar imagem');
    const blob = await response.blob();
    cachedBlobRef.current = { url: imageUrl, blob };
    return blob;
  };

  const copyImage = async () => {
    if (!imageUrl) return;
    setCopyingImage(true);
    try {
      const blob = await getImageBlob();
      if (!blob) return;
      let pngBlob = blob;
      if (blob.type !== 'image/png') {
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
        pngBlob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Falha ao converter imagem')), 'image/png'),
        );
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      toast.success('Imagem copiada! Cole direto na conversa do WhatsApp.');
    } catch {
      toast.error('Não foi possível copiar a imagem neste navegador. Use “Baixar imagem”.');
    } finally {
      setCopyingImage(false);
    }
  };

  const downloadImage = async () => {
    if (!imageUrl) return;
    try {
      const blob = await getImageBlob();
      if (!blob) return;
      downloadBlobFile(blob, `${fileBaseName}.${imageExtensionFromMime(blob.type)}`);
    } catch {
      window.open(imageUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const shareImageAndText = async () => {
    if (!imageUrl) return;
    try {
      const blob = await getImageBlob();
      if (!blob) return;
      const file = new File([blob], `${fileBaseName}.${imageExtensionFromMime(blob.type)}`, {
        type: blob.type || 'image/png',
      });
      await navigator.share({ files: [file], text: message, title: `${campaignLabel} Fio de Gala` });
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') {
        toast.error('Não foi possível compartilhar direto. Use “Copiar imagem” ou “Baixar imagem”.');
      }
    }
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Mensagem copiada!');
    } catch {
      toast.error('Não foi possível copiar o texto.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-muted/40 p-3 space-y-1">
        <p className="font-semibold text-base">{reminder.customer_name}</p>
        <div className="text-sm text-muted-foreground space-y-0.5">
          <p>WhatsApp: {reminder.customer_phone || <span className="text-destructive">sem telefone cadastrado</span>}</p>
          {reminder.customer_document && <p>CPF/CNPJ: {reminder.customer_document}</p>}
          <p>Última loja: <strong className="text-foreground">{reminder.store_name || 'Sem loja vinculada'}</strong></p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg border border-primary/40 bg-primary/10 p-2">
          <p className="text-muted-foreground text-xs">Última compra</p>
          <p className="font-bold text-primary">{formatDateBR(reminder.last_purchase_at)}</p>
          <p className="text-xs">{formatBRL(reminder.last_purchase_total)}</p>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground text-xs">Histórico no período</p>
          <p className="font-semibold">{reminder.purchase_count} compra(s)</p>
          <p className="text-xs">{formatBRL(reminder.purchases_total)}</p>
        </div>
      </div>

      {(imageUrl || onAttachImage) && (
        <div className="space-y-2 rounded-lg border p-2.5 bg-muted/20">
          {onAttachImage && (
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file && onAttachImage) void onAttachImage(file);
              }}
            />
          )}
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Imagem para enviar junto no WhatsApp</p>
            {imageUrl && onAttachImage && (
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => fileRef.current?.click()} disabled={uploadingImage}>
                  <Upload className="h-3.5 w-3.5 mr-1" /> Trocar
                </Button>
                {onRemoveImage && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive" onClick={() => void onRemoveImage()} disabled={uploadingImage} aria-label="Remover imagem">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            )}
          </div>
          {imageUrl ? (
            <>
              <img src={imageUrl} alt={`Imagem da campanha ${campaignLabel}`} className="w-full max-h-56 object-contain rounded-md bg-background border" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" className="flex-1" onClick={copyImage} disabled={copyingImage}>
                  <Copy className="h-3.5 w-3.5 mr-1.5" /> {copyingImage ? 'Copiando...' : 'Copiar imagem'}
                </Button>
                <Button type="button" variant="outline" size="sm" className="flex-1" onClick={downloadImage}>
                  <Download className="h-3.5 w-3.5 mr-1.5" /> Baixar imagem
                </Button>
                {canShareFiles && (
                  <Button type="button" variant="outline" size="sm" className="flex-1" onClick={shareImageAndText}>
                    <Share2 className="h-3.5 w-3.5 mr-1.5" /> Compartilhar tudo
                  </Button>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">No WhatsApp Web, copie a imagem e cole na conversa antes de enviar.</p>
            </>
          ) : (
            <Button type="button" variant="outline" className="w-full h-auto py-4 border-dashed flex flex-col items-center gap-1.5 whitespace-normal" onClick={() => fileRef.current?.click()} disabled={uploadingImage}>
              <ImagePlus className="h-5 w-5 text-muted-foreground" />
              <span className="text-sm font-medium">{uploadingImage ? 'Enviando imagem...' : 'Anexar imagem junto da mensagem'}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {attachSavesGlobally ? 'Fica salva para toda a equipe usar nesta campanha.' : 'A imagem fica disponível neste envio para copiar ou baixar.'}
              </span>
            </Button>
          )}
        </div>
      )}

      {!hideMessage && <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="black-reminder-message" className="text-sm font-medium">{messageLabel}</label>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={copyMessage} disabled={!message.trim()}>
            <Copy className="h-3.5 w-3.5 mr-1" /> Copiar texto
          </Button>
        </div>
        <Textarea id="black-reminder-message" value={message} onChange={(event) => onMessageChange(event.target.value)} rows={6} className="text-sm" />
      </div>}

      {!hideMessage && <div className="flex flex-col sm:flex-row gap-2">
        <Button className="flex-1" disabled={!waLink || sendDisabled} asChild={!!waLink && !sendDisabled}>
          {waLink && !sendDisabled ? (
            <a href={waLink} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4 mr-2" /> Abrir WhatsApp
            </a>
          ) : (
            <span><MessageCircle className="h-4 w-4 mr-2 inline" /> Abrir WhatsApp</span>
          )}
        </Button>
        {onMarkSent && (
          <Button variant="secondary" className="flex-1" onClick={onMarkSent} disabled={saving || sendDisabled || !message.trim()}>
            <Check className="h-4 w-4 mr-2" /> {markSentLabel}
          </Button>
        )}
      </div>}
      {footer}
    </div>
  );
};

export default BlackReminderView;
