import type {ReactElement} from 'react';
import {QRCodeSVG} from 'qrcode.react';

export default function InvitationQRCode(props: {url: string; size?: number}): ReactElement {
    return (
        <div className="flex justify-center p-3 bg-white rounded-md">
            <QRCodeSVG value={props.url} size={props.size ?? 192} />
        </div>
    );
}
