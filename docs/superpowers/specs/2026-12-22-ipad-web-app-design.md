# Monolith for iPad

Offer the existing standalone web app on the same page as the signed Mac downloads and Windows preview. Safari handles installation. The site supplies the instructions, manifest and Home Screen icon. Keep the current launch URL `/` so users reach the normal signed-in or public entry point.

## One shared install guide

Show a visible, numbered guide on `/download` and in Settings → Desktop & iPad. Name all three platforms in the landing footer. Include the address for users starting on a computer, the Share action and the optional More menu, Add to Home Screen, Open as Web App when shown, and Add. Use [Apple’s iPad instructions](https://support.apple.com/guide/ipad/ipad8f1f7a29/ipados). Avoid an installer button since the final action belongs to Safari.

## Scope and performance

The guide and both entry points form one change. The only independent data comes from the existing desktop feeds. Render the guide outside the public page’s suspense boundary and keep it available if both feeds fail. Add zero requests, database operations or client scripts. Preserve desktop installer checks, warnings, and notification anchors.

Verify the public shell, signed-in Settings, landing link, root manifest, icon and narrow layouts. Confirm the final Share sheet and standalone launch on an iPad after release.
