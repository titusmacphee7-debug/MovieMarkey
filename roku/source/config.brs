' Where the TV app finds MovieMarkey's server. Both values are PUBLIC on purpose (the website
' uses the same ones): the server checks this TV's own key before showing anyone's movies.
function TvApiUrl() as String
    return "https://bzrdmpwpobqgackirbao.supabase.co/functions/v1/tv"
end function

function TvApiKey() as String
    return "sb_publishable_5RBC4rB3c-v5uNP-ex5n2A_bJX1m_Fl"
end function

' The address people type on their phone to link a TV (shown on the link screen).
function SiteShort() as String
    return "titusmacphee7-debug.github.io/MovieMarkey"
end function
