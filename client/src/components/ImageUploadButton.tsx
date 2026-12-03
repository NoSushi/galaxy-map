import { useRef, useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { toast } from '@/hooks/use-toast';
import { uploadApi, type UploadKind } from '@/lib/api';

// Base64 inflates files by a third; the server accepts up to ~12 MB encoded.
const MAX_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Uploads an image to this server (converted to WebP, stored locally) and
 * passes back its URL, so markers don't depend on external image hosts.
 */
export function ImageUploadButton({ kind, onUploaded, title = 'Upload image' }: {
  kind: UploadKind;
  onUploaded: (url: string) => void;
  title?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast({ variant: 'destructive', title: 'Unsupported image', description: 'Choose a PNG, JPEG or WebP file.' });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast({ variant: 'destructive', title: 'Image too large', description: 'Choose an image under 8 MB.' });
      return;
    }
    setBusy(true);
    try {
      onUploaded(await uploadApi.upload(kind, file));
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'The image could not be uploaded.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={e => {
          void handleFile(e.target.files?.[0]);
          e.target.value = ''; // allow choosing the same file again
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="h-8 w-8 p-0 shrink-0 border-primary/20 text-primary/70 hover:bg-primary/10"
        title={title}
        aria-label={title}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
      </Button>
    </>
  );
}
