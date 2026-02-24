import {type ReactElement, useEffect, useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';

function useDarkMode(): boolean {
    const [dark, setDark] = useState(() =>
        typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    );
    useEffect(() => {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = (e: MediaQueryListEvent) => setDark(e.matches);
        mq.addEventListener('change', handler);

        // Also watch for .dark class on document (tailwind class strategy)
        const obs = new MutationObserver(() => {
            setDark(document.documentElement.classList.contains('dark') || mq.matches);
        });
        obs.observe(document.documentElement, {attributes: true, attributeFilter: ['class']});

        return () => { mq.removeEventListener('change', handler); obs.disconnect(); };
    }, []);
    return dark;
}

export default function InvitationQRCode(props: {url: string; size?: number}): ReactElement {
    const dark = useDarkMode();
    return (
        <div className="flex justify-center p-3 rounded-md bg-white dark:bg-zinc-900">
            <QRCodeSVG
                value={props.url}
                size={props.size ?? 192}
                fgColor={dark ? '#ffffff' : '#000000'}
                bgColor={dark ? '#18181b' : '#ffffff'}
            />
        </div>
    );
}
