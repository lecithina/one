import {type ReactElement, useEffect, useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';

function checkDark(): boolean {
    if (typeof window === 'undefined') return false;
    return document.documentElement.classList.contains('dark')
        || window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function useDarkMode(): boolean {
    const [dark, setDark] = useState(checkDark);
    useEffect(() => {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = () => setDark(checkDark());
        mq.addEventListener('change', handler);

        // Watch for .dark class toggle (tailwind class strategy)
        const obs = new MutationObserver(handler);
        obs.observe(document.documentElement, {attributes: true, attributeFilter: ['class']});

        return () => { mq.removeEventListener('change', handler); obs.disconnect(); };
    }, []);
    return dark;
}

export default function InvitationQRCode(props: {url: string; size?: number}): ReactElement {
    const dark = useDarkMode();
    return (
        <div className="flex justify-center p-3 rounded-md" style={{backgroundColor: dark ? '#18181b' : '#ffffff'}}>
            <QRCodeSVG
                value={props.url}
                size={props.size ?? 192}
                fgColor={dark ? '#ffffff' : '#000000'}
                bgColor={dark ? '#18181b' : '#ffffff'}
            />
        </div>
    );
}
