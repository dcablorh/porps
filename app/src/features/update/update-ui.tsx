import { Pressable, Text, View } from 'react-native'
import { F, L } from '../solgo/modes/tokens'
import { Card, Pill, Tag } from '../solgo/modes/ui'
import { useAppUpdate } from './update-store'

const TIP = 'Your data and session stay. Android may ask to allow installs from your browser once.'
const mono = { fontFamily: F.mono, color: L.text }

/** Slim tappable bar under the console header. Takes no space when there is no update. */
export function UpdateBanner() {
  const { update, open } = useAppUpdate()
  if (!update) return null
  return (
    <Pressable
      testID="update-banner"
      accessibilityRole="button"
      accessibilityLabel={`Update available: version ${update.versionName}. Tap to update.`}
      onPress={() => void open()}
      style={{
        minHeight: 44,
        marginHorizontal: 8,
        marginBottom: 4,
        backgroundColor: L.yellow,
        borderWidth: 2,
        borderColor: L.line,
        borderRadius: 100,
        paddingHorizontal: 10,
        paddingVertical: 8,
        justifyContent: 'center',
      }}
    >
      <Text style={[mono, { fontSize: 11, letterSpacing: 0.4, color: L.ink }]} numberOfLines={2}>
        {`UPDATE AVAILABLE: v${update.versionName}. TAP TO UPDATE`}
      </Text>
    </Pressable>
  )
}

/** Settings card: current version, up-to-date / update, and a manual check. */
export function UpdateSettingsRow() {
  const { installedName, installedCode, update, checking, check, open } = useAppUpdate()
  const version = `v${installedName}${installedCode ? ` (build ${installedCode})` : ''}`
  return (
    <View style={{ marginTop: 12 }} testID="update-settings">
      <Card>
        <Tag>APP VERSION</Tag>
        <Text style={[mono, { fontSize: 16, marginTop: 4 }]}>{version}</Text>
        {update ? (
          <>
            <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: L.text, marginTop: 8 }}>
              {`Update available: v${update.versionName}.${update.notes ? ` ${update.notes}` : ''}`}
            </Text>
            <View style={{ marginTop: 10 }}>
              <Pill
                label={checking ? 'CHECKING…' : `UPDATE TO v${update.versionName}`}
                onPress={() => void open()}
                disabled={checking}
              />
            </View>
            <Text style={[mono, { fontSize: 9, color: L.dim, marginTop: 8, letterSpacing: 0.3 }]}>
              {TIP}
            </Text>
          </>
        ) : (
          <>
            <Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 20, color: L.text, marginTop: 8 }}>
              {checking ? 'Checking for updates…' : "You're up to date."}
            </Text>
            <View style={{ marginTop: 10 }}>
              <Pill
                label={checking ? 'CHECKING…' : 'CHECK FOR UPDATES'}
                onPress={() => void check('manual')}
                disabled={checking}
              />
            </View>
          </>
        )}
      </Card>
    </View>
  )
}
