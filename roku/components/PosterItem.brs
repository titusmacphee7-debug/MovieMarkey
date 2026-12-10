sub init()
    m.body = m.top.FindNode("body")
    m.ring = m.top.FindNode("ring")
    m.card = m.top.FindNode("card")
    m.cardTitle = m.top.FindNode("cardTitle")
    m.art = m.top.FindNode("art")
end sub

sub onContent()
    item = m.top.itemContent
    if item = invalid then return
    m.card.color = item.tint
    m.cardTitle.text = item.title
    m.art.uri = item.HDPosterUrl
end sub

sub onFocus()
    f = m.top.focusPercent
    s = 1 + 0.08 * f
    m.body.scale = [s, s]
    m.ring.opacity = f
end sub
