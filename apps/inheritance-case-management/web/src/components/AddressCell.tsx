import { cn } from "@/lib/utils"
import { migrateLegacyPersonAddress } from "@/lib/person-address"
import { formatPostalCodeForDisplay } from "@/lib/postal-code-format"

interface AddressCellProps {
    postalCode?: string | null
    address?: string | null
    addressFromPostalCode?: string | null
    addressManual?: string | null
    className?: string
}

export function AddressCell({ postalCode, address, addressFromPostalCode, addressManual, className }: AddressCellProps) {
    const formattedPostalCode = formatPostalCodeForDisplay(postalCode)
    const { address: normalizedAddress } = migrateLegacyPersonAddress({
        address,
        addressFromPostalCode,
        addressManual,
    })

    if (!formattedPostalCode && !normalizedAddress) {
        return <span className="text-muted-foreground">-</span>
    }

    return (
        <div
            className={cn("w-full min-w-0 space-y-0.5", className)}
        >
            {formattedPostalCode && (
                <div className="text-xs leading-4 text-muted-foreground">
                    {formattedPostalCode}
                </div>
            )}
            {normalizedAddress && (
                <div className="whitespace-normal break-words text-sm leading-5 text-foreground">
                    {normalizedAddress}
                </div>
            )}
        </div>
    )
}
